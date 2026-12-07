"""From a free-text question to validated filters, then to trails from the Montaro database.

The model only fills in filters through a tool call; trails come exclusively from the trail list
service of `GET /api/v1/trails`. The model never writes descriptions or facts about trails.
"""

import hashlib
import time
import uuid
from dataclasses import dataclass
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.ai_search.llm import LLMClient, LLMUnavailableError, Tool
from montaro_api.modules.ai_search.schemas import (
    TOOL_SCHEMA,
    AiFilters,
    AiSearchResponse,
    AiSearchResults,
    Chip,
    clean_unsupported,
)
from montaro_api.modules.search.service import search
from montaro_api.modules.trails.service import TrailFilters, list_trails, summaries

log = get_logger("montaro.ai_search")

AREA_MIN_SCORE = 0.5
PAGE_SIZE = 20
USER_LIMIT_PER_HOUR = 20
ANONYMOUS_LIMIT_PER_HOUR = 5
WINDOW_S = 3600

FILTER_TOOL = Tool(
    name="set_trail_filters",
    description="Set the filters of the Montaro trail list for the user's request.",
    input_schema=TOOL_SCHEMA,
)

SYSTEM_PROMPT = """\
You turn a hiker's request into filters for the trail list of Montaro, an app for the mountains \
of Romania. Answer only by calling the set_trail_filters tool, exactly once.

Rules:
- Fill in only what the request asks for; every other filter is null. Do not guess.
- Units: lengths and climbing in metres, durations in seconds (1 h = 3600 s). \
"under 12 km" -> length_max 12000; "at least 800 m of climbing" -> ascent_min 800; \
"a half-day hike" -> duration_max 14400; "a day hike" -> duration_max 28800.
- activity: hiking unless the request names another one (mtb, bicycle, running, ski_touring, \
snowshoe, via_ferrata).
- effort: 1 easy, 2 moderate, 3 hard, 4 very hard. "easy" -> [1]; "not too hard" -> [1, 2].
- sac_max is the hardest SAC grade allowed (T1 easy walking ... T6 difficult alpine terrain). \
Use it only when the request limits technical difficulty ("no exposed sections" -> T3).
- Trail markings: shape stripe, cross, triangle or dot; colour red, blue or yellow \
("bandă roșie" -> stripe + red).
- loop true for a loop / circuit, false only when the request asks for a one-way trail.
- has_hut true when the request wants a hut, cabin or shelter on the trail; has_water true when it \
wants a spring or drinking water on the trail. A lake, waterfall or river is not drinking water.
- sort only when the request asks for an order (shortest first -> length_asc, longest -> \
length_desc, least climbing -> ascent_asc, most climbing -> ascent_desc).
- area_name: the mountain range, park, county or town the request names, written as in the request \
("lângă Brașov" -> "Brașov"). Only one; null if none.
- unsupported: every wish the filters cannot express (a lake, a view, parking, dogs, a date, the \
weather, "safe", ...), as short phrases in the language of the request. Never drop a wish silently.
- Do not describe, recommend or invent trails, and do not judge whether a trail is safe.
"""


@dataclass(frozen=True)
class Extraction:
    filters: AiFilters
    unsupported: list[str]
    provider: str
    model: str


def query_hash(query: str) -> str:
    """A stable reference to a question for the logs; the text itself is never logged."""
    return hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]


def build_prompt(query: str, locale: str) -> str:
    language = "English" if locale == "en" else "Romanian"
    return f"Interface language: {language}.\nRequest:\n{query}"


async def extract_filters(llm: LLMClient, query: str, locale: str) -> Extraction:
    """Ask the model for filters and validate them. Raises `AppError` 502 on provider failure."""
    started = time.perf_counter()
    reference = query_hash(query)
    try:
        call = await llm.call_tool(
            system=SYSTEM_PROMPT, prompt=build_prompt(query, locale), tool=FILTER_TOOL
        )
    except LLMUnavailableError as exc:
        log.warning(
            "ai_search_failed",
            query_hash=reference,
            duration_ms=round((time.perf_counter() - started) * 1000),
            provider=llm.provider,
            model=llm.model,
            reason=str(exc),
        )
        raise AppError(
            "provider_unavailable", 502, "The AI search provider is unavailable."
        ) from exc
    raw_filters = call.input.get("filters")
    filters = AiFilters.model_validate(raw_filters if isinstance(raw_filters, dict) else {})
    unsupported = clean_unsupported(call.input.get("unsupported"))
    log.info(
        "ai_search",
        query_hash=reference,
        duration_ms=round((time.perf_counter() - started) * 1000),
        filter_keys=sorted(filters.as_dict()),
        unsupported_count=len(unsupported),
        provider=llm.provider,
        model=call.model,
    )
    return Extraction(filters, unsupported, llm.provider, call.model)


async def resolve_area(db: Database, name: str) -> tuple[uuid.UUID, str] | None:
    """The best-matching area for `name`, when the search is confident enough."""
    hits = await search(db, name, ("area",), None, 1)
    if not hits or hits[0].score < AREA_MIN_SCORE:
        return None
    row = hits[0].row
    return row["ref_id"], str(row["name"])


def trail_filters(filters: dict[str, Any], area_id: uuid.UUID | None) -> TrailFilters:
    return TrailFilters(
        activity=filters["activity"],
        length_min=filters.get("length_min"),
        length_max=filters.get("length_max"),
        ascent_min=filters.get("ascent_min"),
        ascent_max=filters.get("ascent_max"),
        duration_max=filters.get("duration_max"),
        effort=list(filters.get("effort") or []),
        sac_max=filters.get("sac_max"),
        marking_shape=list(filters.get("marking_shape") or []),
        marking_color=list(filters.get("marking_color") or []),
        area_id=area_id,
        loop=filters.get("loop"),
        has_hut=bool(filters.get("has_hut")),
        has_water=bool(filters.get("has_water")),
        sort=filters.get("sort") or "relevance",
    )


def chips_of(filters: dict[str, Any]) -> list[Chip]:
    chips = []
    for key, value in filters.items():
        if key == "area_id" or (key == "activity" and value == "hiking"):
            continue
        chips.append(Chip(field=key, value=value))
    return chips


async def ai_search(db: Database, llm: LLMClient, query: str, locale: str) -> AiSearchResponse:
    extraction = await extract_filters(llm, query, locale)
    filters = extraction.filters.as_dict()
    unsupported = list(extraction.unsupported)
    area_id: uuid.UUID | None = None
    if "area_name" in filters:
        area = await resolve_area(db, filters["area_name"])
        if area is None:
            if filters["area_name"] not in unsupported:
                unsupported.append(filters["area_name"])
            del filters["area_name"]
        else:
            area_id, filters["area_name"] = area
            filters["area_id"] = str(area_id)
    page = await list_trails(db, trail_filters(filters, area_id), PAGE_SIZE, None)
    return AiSearchResponse(
        filters=filters,
        chips=chips_of(filters),
        unsupported=unsupported,
        results=AiSearchResults(
            items=await summaries(db, page.trails, locale), next_cursor=page.next_cursor
        ),
        provider=extraction.provider,
        model=extraction.model,
    )


async def check_rate_limit(redis: Redis, user_id: uuid.UUID | None, client_ip: str) -> None:
    """20 questions per hour per signed-in user, 5 per hour per anonymous IP."""
    if user_id is not None:
        identity, limit = f"user:{user_id}", USER_LIMIT_PER_HOUR
    else:
        identity, limit = f"ip:{client_ip}", ANONYMOUS_LIMIT_PER_HOUR
    now = int(time.time())
    bucket = f"rl:ai_search:{identity}:{now // WINDOW_S}"
    try:
        count = await redis.incr(bucket)
        if count == 1:
            await redis.expire(bucket, WINDOW_S)
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Rate limiter unavailable.") from exc
    if count > limit:
        raise AppError(
            "rate_limited",
            429,
            "Too many requests.",
            {"limit": limit, "window_s": WINDOW_S},
            headers={"Retry-After": str(max(WINDOW_S - now % WINDOW_S, 1))},
        )
