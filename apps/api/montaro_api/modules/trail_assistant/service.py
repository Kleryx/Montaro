"""Answers about one trail, only from the facts of its page.

The model receives the trail's facts (details, elevation summary, steepest sections, points of
interest) and a question, and answers through one tool call. Two checks do not depend on the
model: safety questions get a fixed answer without any model call, and every number in an answer
must exist in the facts (in any common format), otherwise the answer is replaced by the refusal.
"""

import re
import time
import unicodedata
import uuid
from collections import Counter
from collections.abc import Awaitable, Callable
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.ai_search.llm import LLMClient, LLMUnavailableError, Tool
from montaro_api.modules.ai_search.service import query_hash
from montaro_api.modules.trail_assistant.schemas import (
    ANSWER_TOOL_SCHEMA,
    FACT_FIELDS,
    MAX_ANSWER,
    AskResponse,
)
from montaro_api.modules.trail_profile.service import build_profile, load_profile_data
from montaro_api.modules.trails.service import trail_detail

log = get_logger("montaro.trail_assistant")

# Burst guard on top of the daily limit of the plan (it existed before the daily limits).
LIMIT_PER_HOUR = 10
WINDOW_S = 3600
MAX_POIS = 60
MAX_DESCRIPTION = 1000

REFUSAL = {
    "ro": "Nu am informații despre asta în datele Montaro.",
    "en": "I have no information about that in the Montaro data.",
}
SAFETY_ANSWER = {
    "ro": (
        "Nu putem spune dacă un traseu e sigur. Verifică vremea, condițiile și alertele "
        "și spune cuiva unde mergi."
    ),
    "en": (
        "We cannot say whether a trail is safe. Check the weather, the conditions and the "
        "alerts, and tell someone where you are going."
    ),
}

# Prefixes of normalized words (no diacritics, lower case) that make a question a safety question.
SAFETY_PREFIXES = (
    "sigur",
    "periculos",
    "pericol",
    "risc",
    "safe",
    "danger",
    "risk",
)
# An answer that calls a trail safe or guaranteed is never shown, whatever the model wrote.
SAFE_CLAIM_PREFIXES = ("sigur", "garant", "safe", "guarant", "fara pericol", "no danger")

ANSWER_TOOL = Tool(
    name="answer_trail_question",
    description="Give the answer to the hiker's question about this trail, based on the facts.",
    input_schema=ANSWER_TOOL_SCHEMA,
)

SYSTEM_PROMPT = """\
You answer a hiker's question about one trail of Montaro, an app for the mountains of Romania. \
Answer only by calling the answer_trail_question tool, exactly once.

Rules:
- Use only the FACTS block of the request. Never use outside knowledge, and never guess.
- Every number in your answer must appear in the facts or be a plain unit conversion of one \
(metres to kilometres, seconds to hours and minutes). Do not compute anything else.
- used_fields lists the fact groups you used: trail, elevation, steepest, pois.
- A value that is null or missing is unknown: say it is unknown, never 0.
- If the facts do not contain the answer, answer with exactly this sentence and an empty \
used_fields: "{refusal}"
- Never say a trail or a condition is safe, free of danger or guaranteed. Do not encourage risk or \
speed. Keep the answer short.
- Write the answer in {language}.
"""


def normalize(text: str) -> str:
    """Lower case without diacritics: `Siguranță` -> `siguranta`."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", normalize(text))


def is_safety_question(question: str) -> bool:
    return any(w.startswith(SAFETY_PREFIXES) for w in words(question))


def claims_safety(answer: str) -> bool:
    normalized = normalize(answer)
    return any(w.startswith(SAFE_CLAIM_PREFIXES) for w in words(answer)) or any(
        phrase in normalized for phrase in ("fara pericol", "no danger", "free of danger")
    )


# --- the facts -------------------------------------------------------------------------------


def _text(value: Any, limit: int) -> str | None:
    return value[:limit] if isinstance(value, str) and value else None


async def build_facts(db: Database, trail: Document, locale: str) -> dict[str, Any]:
    """The facts of the trail page; unknown values stay `None`. No personal data."""
    detail = await trail_detail(db, trail, locale)
    ascent, descent = detail.ascent_m, detail.descent_m
    steepest: list[dict[str, Any]] | None = None
    try:
        profile = build_profile(await load_profile_data(db, trail), trail, "forward")
    except AppError:  # no profile computed yet: those facts are unknown, not zero
        profile = None
    if profile is not None:
        ascent, descent = profile.ascent_m, profile.descent_m
        steepest = [s.model_dump() for s in profile.steepest]
    marking = detail.marking
    pois = detail.pois
    categories = Counter(p.category for p in pois)
    return {
        "trail": {
            "name": detail.name,
            "from": detail.from_name,
            "to": detail.to_name,
            "ref": detail.ref,
            "activity": detail.activity,
            "marking": {"shape": marking.shape, "color": marking.color} if marking else None,
            "length_m": detail.length_m,
            "duration_s": detail.duration_s,
            "duration_reverse_s": detail.duration_reverse_s,
            "effort_1_to_4": detail.effort,
            "sac_scale_max": detail.sac_scale_max,
            "is_loop": detail.is_loop,
            "dog_policy": detail.dog_policy,
            "areas": [a.name for a in detail.areas if a.name],
            "description": _text(detail.description, MAX_DESCRIPTION),
        },
        "elevation": {
            "min_ele_m": detail.min_ele_m,
            "max_ele_m": detail.max_ele_m,
            "ascent_m": ascent,
            "descent_m": descent,
        },
        "steepest": {"sections": steepest, "window_m": 200} if steepest is not None else None,
        "pois": {
            "total": len(pois),
            "count_by_category": dict(sorted(categories.items())),
            "listed": [
                {
                    "category": p.category,
                    "name": p.name,
                    "ele_m": p.ele_m,
                    "distance_along_m": p.distance_along_m,
                    "distance_from_trail_m": p.distance_from_trail_m,
                }
                for p in pois[:MAX_POIS]
            ],
            "listed_count": min(len(pois), MAX_POIS),
        },
    }


# --- checking the numbers --------------------------------------------------------------------

NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


def _decimals(token: str) -> int:
    """Decimal places of a printed number; `1.200` and `1,200` read as thousands, not decimals."""
    match = re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", token)
    if match:
        return 0
    parts = re.split(r"[.,]", token)
    return len(parts[-1]) if len(parts) == 2 else 0


def _value(token: str) -> float:
    if _decimals(token) == 0 and re.search(r"[.,]", token):
        return float(re.sub(r"[.,]", "", token))
    return float(token.replace(",", "."))


def _numbers_in(value: Any, key: str = "") -> set[float]:
    """Every number in the facts with its conversions, by the unit in the key: metres also as
    kilometres, seconds also as minutes, hours, and the parts of "h min". Digits inside names and
    descriptions count as they are."""
    found: set[float] = set()
    if isinstance(value, bool) or value is None:
        return found
    if isinstance(value, int | float):
        number = float(value)
        found.add(number)
        if key.endswith("_m") or key == "length_m":
            found.add(number / 1000)
        if key.endswith("_s"):
            minutes = round(number / 60)
            found |= {number / 60, number / 3600, float(minutes % 60), float(minutes // 60)}
    elif isinstance(value, str):
        found |= {_value(t) for t in NUMBER.findall(value)}
    elif isinstance(value, dict):
        for name, item in value.items():
            found |= _numbers_in(item, str(name))
    elif isinstance(value, list):
        for item in value:
            found |= _numbers_in(item, key)
    return found


def allowed_values(facts: dict[str, Any]) -> set[float]:
    return _numbers_in(facts)


def numbers_supported(answer: str, facts: dict[str, Any]) -> bool:
    """Every number of the answer equals a fact (or a conversion of one) at its own precision."""
    allowed = allowed_values(facts)
    for token in NUMBER.findall(answer):
        decimals = _decimals(token)
        number = _value(token)
        if not any(round(candidate, decimals) == number for candidate in allowed):
            return False
    return True


# --- asking ----------------------------------------------------------------------------------


def refusal(locale: str) -> AskResponse:
    return AskResponse(answer=REFUSAL[locale], used_fields=[], refused=True)


def build_prompt(facts: dict[str, Any], question: str) -> str:
    import json

    return f"FACTS:\n{json.dumps(facts, ensure_ascii=False)}\n\nQUESTION:\n{question}"


async def ask(
    db: Database,
    llm: LLMClient,
    trail: Document,
    question: str,
    locale: str,
    record_usage: Callable[[Any], Awaitable[None]] | None = None,
) -> AskResponse:
    """The answer for `question`; safety questions never reach the model. `record_usage` gets
    the provider's token counts after a call (the daily cost ceiling)."""
    if is_safety_question(question):
        return AskResponse(answer=SAFETY_ANSWER[locale], used_fields=[], refused=True)
    facts = await build_facts(db, trail, locale)
    language = "English" if locale == "en" else "Romanian"
    system = SYSTEM_PROMPT.format(refusal=REFUSAL[locale], language=language)
    started = time.perf_counter()
    reference = query_hash(question)
    try:
        call = await llm.call_tool(
            system=system, prompt=build_prompt(facts, question), tool=ANSWER_TOOL
        )
    except LLMUnavailableError as exc:
        log.warning(
            "trail_assistant_failed",
            query_hash=reference,
            duration_ms=round((time.perf_counter() - started) * 1000),
            provider=llm.provider,
            reason=str(exc),
        )
        raise AppError(
            "provider_unavailable", 502, "The assistant provider is unavailable."
        ) from exc
    if record_usage is not None:
        await record_usage(call.raw.get("usage"))
    answer = call.input.get("answer")
    raw_fields = call.input.get("used_fields")
    used = [f for f in FACT_FIELDS if isinstance(raw_fields, list) and f in raw_fields]
    result = checked(answer, used, facts, locale)
    log.info(
        "trail_assistant",
        query_hash=reference,
        duration_ms=round((time.perf_counter() - started) * 1000),
        refused=result.refused,
        used_fields=result.used_fields,
        provider=llm.provider,
        model=call.model,
    )
    return result


def checked(answer: Any, used: list[str], facts: dict[str, Any], locale: str) -> AskResponse:
    """The model's answer, or the refusal when it cannot be trusted."""
    if not isinstance(answer, str) or not answer.strip():
        return refusal(locale)
    answer = " ".join(answer.split())
    if answer in REFUSAL.values():
        return refusal(locale)
    if (
        not used
        or len(answer) > MAX_ANSWER
        or claims_safety(answer)
        or not numbers_supported(answer, facts)
    ):
        return refusal(locale)
    return AskResponse(answer=answer, used_fields=used, refused=False)  # type: ignore[arg-type]


async def check_rate_limit(redis: Redis, user_id: uuid.UUID) -> None:
    """10 questions per hour per signed-in user."""
    now = int(time.time())
    bucket = f"rl:trail_assistant:user:{user_id}:{now // WINDOW_S}"
    try:
        count = await redis.incr(bucket)
        if count == 1:
            await redis.expire(bucket, WINDOW_S)
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Rate limiter unavailable.") from exc
    if count > LIMIT_PER_HOUR:
        raise AppError(
            "rate_limited",
            429,
            "Too many requests.",
            {"limit": LIMIT_PER_HOUR, "window_s": WINDOW_S},
            headers={"Retry-After": str(max(WINDOW_S - now % WINDOW_S, 1))},
        )
