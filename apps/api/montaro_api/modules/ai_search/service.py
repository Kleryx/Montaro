"""From a free-text question to validated filters, then to trails from the Montaro database.

The model only fills in filters through a tool call; trails come exclusively from the trail list
service of `GET /api/v1/trails`. The model never writes descriptions or facts about trails.
"""

import hashlib
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.ai_search import budget
from montaro_api.modules.ai_search.cache import (
    CachedExtraction,
    cache_key,
    get_cached,
    put_cached,
)
from montaro_api.modules.ai_search.llm import LLMClient, LLMUnavailableError, Tool
from montaro_api.modules.ai_search.schemas import (
    TOOL_SCHEMA,
    AiFilters,
    AiSearchResponse,
    AiSearchResults,
    Chip,
    Fallback,
    Quota,
    clean_unsupported,
)
from montaro_api.modules.ai_search.settings import AiSettings
from montaro_api.modules.ai_search.turnstile import verify_turnstile
from montaro_api.modules.entitlements import service as entitlements
from montaro_api.modules.search.service import find_massif, search
from montaro_api.modules.trails.service import TrailFilters, list_trails, summaries

log = get_logger("montaro.ai_search")

AREA_MIN_SCORE = 0.5
PAGE_SIZE = 20
# The daily limits come from the plans (`entitlements/plans.py`). These hourly numbers are only a
# burst guard on top of them (they existed before the daily limits); the owner may remove them.
USER_LIMIT_PER_HOUR = 20
ANONYMOUS_LIMIT_PER_HOUR = 5
WINDOW_S = 3600
LIMIT_SIGNED_IN = "ai_search_per_day"
LIMIT_ANONYMOUS = "ai_search_anon_per_day"

FILTER_TOOL = Tool(
    name="set_trail_filters",
    description="Set the filters of the Muntaro trail list for the user's request.",
    input_schema=TOOL_SCHEMA,
)

SYSTEM_PROMPT = """\
You turn a hiker's request into filters for the trail list of Muntaro, an app for the mountains \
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
    # The provider's token counts, for the daily budget; `None` for a cached answer.
    usage: Any = None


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
    return Extraction(filters, unsupported, llm.provider, call.model, call.raw.get("usage"))


async def resolve_area(db: Database, name: str) -> tuple[uuid.UUID, str] | None:
    """The area for `name`: a massif by its name first ("Bucegi" is not in the search index,
    #1023), then the best-matching area when the search is confident enough."""
    if massif := await find_massif(db, [name]):
        return massif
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
    return await answer_from(db, await extract_filters(llm, query, locale), locale)


# --- Progress events -------------------------------------------------------------------------
# The streaming endpoint reports the steps the service really takes, in the order it takes them.
# Nothing here is estimated: a step is "running" while its work is awaited and "done" when that
# work returned. A step that does not happen for a question (no area named, no order asked for)
# is not announced at all.

STEP_UNDERSTAND = "understand"
STEP_AREA = "area"
STEP_FILTER = "filter"
STEP_SORT = "sort"

Event = dict[str, Any]


def step_event(step: str, status: str, **data: Any) -> Event:
    return {"type": "step", "step": step, "status": status, **data}


def result_event(response: AiSearchResponse) -> Event:
    return {"type": "result", "response": response}


async def answer_events(
    db: Database, extraction: Extraction, locale: str, *, cached: bool = False
) -> AsyncIterator[Event]:
    """Trails for the filters of an extraction (fresh from the model or from the cache), as
    progress events followed by the `result` event."""
    yield step_event(STEP_UNDERSTAND, "done", cached=cached)
    filters = extraction.filters.as_dict()
    unsupported = list(extraction.unsupported)
    area_id: uuid.UUID | None = None
    if "area_name" in filters:
        asked = filters["area_name"]
        yield step_event(STEP_AREA, "running", name=asked)
        area = await resolve_area(db, asked)
        if area is None:
            if asked not in unsupported:
                unsupported.append(asked)
            del filters["area_name"]
            yield step_event(STEP_AREA, "done", name=asked, found=False)
        else:
            area_id, filters["area_name"] = area
            filters["area_id"] = str(area_id)
            yield step_event(STEP_AREA, "done", name=filters["area_name"], found=True)
    yield step_event(STEP_FILTER, "running")
    page = await list_trails(db, trail_filters(filters, area_id), PAGE_SIZE, None)
    yield step_event(
        STEP_FILTER, "done", count=len(page.trails), has_more=page.next_cursor is not None
    )
    sort = filters.get("sort")
    if sort:
        # The order is applied by the same query; the step is announced once the list is back.
        yield step_event(STEP_SORT, "done", sort=sort)
    items = await summaries(db, page.trails, locale)
    yield result_event(
        AiSearchResponse(
            filters=filters,
            chips=chips_of(filters),
            unsupported=unsupported,
            results=AiSearchResults(items=items, next_cursor=page.next_cursor),
            provider=extraction.provider,
            model=extraction.model,
            cached=cached,
        )
    )


async def last_response(events: AsyncIterator[Event]) -> AiSearchResponse:
    """The response carried by the final `result` event of a stream of events."""
    response: AiSearchResponse | None = None
    async for event in events:
        if event["type"] == "result":
            response = event["response"]
    if response is None:  # pragma: no cover - every stream ends with a result
        raise AppError("internal_error", 500, "The search produced no result.")
    return response


async def answer_from(db: Database, extraction: Extraction, locale: str) -> AiSearchResponse:
    """Trails for the filters of an extraction (fresh from the model or from the cache)."""
    return await last_response(answer_events(db, extraction, locale))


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


def quota_of(usage: entitlements.Usage) -> Quota:
    return Quota(limit=usage.limit, remaining=usage.remaining, resets_in_s=usage.resets_in_s)


def limit_name(user_id: uuid.UUID | None) -> str:
    return LIMIT_SIGNED_IN if user_id is not None else LIMIT_ANONYMOUS


def identity_of(user_id: uuid.UUID | None, client_ip: str) -> str:
    return str(user_id) if user_id is not None else client_ip


async def current_quota(
    db: Database, redis: Redis, user_id: uuid.UUID | None, client_ip: str
) -> tuple[Quota, str]:
    """The caller's AI searches left today, and the id of the caller's plan."""
    ent = await entitlements.entitlements_of(db, user_id)
    name, identity = limit_name(user_id), identity_of(user_id, client_ip)
    return quota_of(await entitlements.usage(redis, ent, name, identity)), ent.plan


async def fallback_search(
    db: Database, query: str, locale: str, reason: Fallback, quota: Quota
) -> AiSearchResponse:
    """The regular trail search, for when the AI answer is not available. The response says so;
    nothing here is presented as an AI answer."""
    hits = await search(db, query, ("trail",), None, PAGE_SIZE)
    ids = [hit.row["ref_id"] for hit in hits]
    docs = {doc["_id"]: doc for doc in await db[m.TRAILS].find({"_id": {"$in": ids}}).to_list(None)}
    trails = [docs[i] for i in ids if i in docs]
    return AiSearchResponse(
        filters={},
        chips=[],
        unsupported=[],
        results=AiSearchResults(items=await summaries(db, trails, locale), next_cursor=None),
        provider="none",
        model="",
        fallback=reason,
        quota=quota,
    )


async def guarded_ai_search_events(
    db: Database,
    redis: Redis,
    settings: AiSettings,
    llm: LLMClient,
    user_id: uuid.UUID | None,
    client_ip: str,
    query: str,
    locale: str,
    turnstile_token: str | None,
) -> AsyncIterator[Event]:
    """AI search with the bot check (no account), the daily limit of the plan, the 24-hour cache
    and the daily cost ceiling. Order: bot check, cache, ceiling, limit, model.

    Yields the progress events and ends with the `result` event. The bot check, the ceiling and
    the limit run before the first event, so their errors are raised before anything is yielded.
    An error after that (a failed step) is raised too; the caller reports it.
    """
    if user_id is None:
        await verify_turnstile(settings, turnstile_token, client_ip)
    name, identity = limit_name(user_id), identity_of(user_id, client_ip)
    ent = await entitlements.entitlements_of(db, user_id)
    key = cache_key(query, locale, llm.model)
    cached = await get_cached(redis, key)
    if cached is None and await budget.is_exhausted(redis, settings):
        # Nothing was spent, so the use is not counted either.
        quota = quota_of(await entitlements.usage(redis, ent, name, identity))
        yield result_event(await fallback_search(db, query, locale, "budget_exhausted", quota))
        return
    quota = quota_of(await entitlements.consume(redis, ent, name, identity))
    if cached is not None:
        extraction = Extraction(cached.filters, cached.unsupported, cached.provider, cached.model)
        async for event in answer_events(db, extraction, locale, cached=True):
            if event["type"] == "result":
                event["response"].quota = quota
            yield event
        return
    yield step_event(STEP_UNDERSTAND, "running")
    try:
        extraction = await extract_filters(llm, query, locale)
    except AppError as exc:
        if exc.code != "provider_unavailable" or exc.status != 502:
            raise
        yield step_event(STEP_UNDERSTAND, "error", code=exc.code, message=exc.message)
        yield result_event(await fallback_search(db, query, locale, "provider_unavailable", quota))
        return
    await budget.record_call(redis, settings, extraction.usage)
    await put_cached(
        redis,
        key,
        CachedExtraction(
            extraction.filters, extraction.unsupported, extraction.provider, extraction.model
        ),
        settings.cache_ttl_s,
    )
    async for event in answer_events(db, extraction, locale):
        if event["type"] == "result":
            event["response"].quota = quota
        yield event


async def guarded_ai_search(
    db: Database,
    redis: Redis,
    settings: AiSettings,
    llm: LLMClient,
    user_id: uuid.UUID | None,
    client_ip: str,
    query: str,
    locale: str,
    turnstile_token: str | None,
) -> AiSearchResponse:
    """The same as `guarded_ai_search_events`, for the caller that only wants the answer."""
    return await last_response(
        guarded_ai_search_events(
            db, redis, settings, llm, user_id, client_ip, query, locale, turnstile_token
        )
    )
