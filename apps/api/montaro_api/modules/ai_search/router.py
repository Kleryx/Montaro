"""POST /api/v1/ai-search: a question in words, answered with filters and trails from Montaro."""

import json
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user_optional
from montaro_api.modules.ai_search.llm import LLMClient, LLMNotConfiguredError, llm_client
from montaro_api.modules.ai_search.schemas import (
    MAX_QUERY,
    MIN_QUERY,
    AiSearchRequest,
    AiSearchResponse,
    QuotaResponse,
)
from montaro_api.modules.ai_search.service import (
    Event,
    check_rate_limit,
    current_quota,
    guarded_ai_search,
    guarded_ai_search_events,
)
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings

router = APIRouter(prefix="/ai-search", tags=["ai-search"])
log = get_logger("montaro.ai_search")


def configured_llm(settings: Annotated[AiSettings, Depends(get_ai_settings)]) -> LLMClient:
    """The language-model client; `503 provider_not_configured` without an API key."""
    try:
        return llm_client(settings)
    except LLMNotConfiguredError as exc:
        raise AppError(
            "provider_not_configured", 503, "AI search is not configured; use the trail search."
        ) from exc


def configured_search_llm(settings: Annotated[AiSettings, Depends(get_ai_settings)]) -> LLMClient:
    """The client of AI search: the small, cheap model of `MONTARO_AI_SEARCH_MODEL`."""
    search_settings = settings.model_copy(
        update={"model": settings.search_model, "effort": settings.search_effort}
    )
    try:
        return llm_client(search_settings)
    except LLMNotConfiguredError as exc:
        raise AppError(
            "provider_not_configured", 503, "AI search is not configured; use the trail search."
        ) from exc


@router.get("/quota", response_model=QuotaResponse)
async def quota_endpoint(
    request: Request,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    settings: Annotated[AiSettings, Depends(get_ai_settings)],
) -> QuotaResponse:
    """How many AI searches the caller has left today, and whether the bot check is on."""
    client_ip = request.client.host if request.client else "unknown"
    quota, plan = await current_quota(db, redis, user.id if user else None, client_ip)
    configured = settings.turnstile_configured
    return QuotaResponse(
        signed_in=user is not None,
        plan=plan,
        quota=quota,
        turnstile_configured=configured,
        turnstile_site_key=settings.turnstile_site_key if configured else None,
    )


def clean_query(body: AiSearchRequest) -> str:
    query = " ".join(body.query.split())
    if len(query) < MIN_QUERY:
        raise AppError("query_too_short", 422, "The question is too short.", {"min": MIN_QUERY})
    if len(query) > MAX_QUERY:
        raise AppError("query_too_long", 422, "The question is too long.", {"max": MAX_QUERY})
    return query


@router.post("", response_model=AiSearchResponse)
async def ai_search_endpoint(
    body: AiSearchRequest,
    request: Request,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    settings: Annotated[AiSettings, Depends(get_ai_settings)],
    llm: Annotated[LLMClient, Depends(configured_search_llm)],
) -> AiSearchResponse:
    query = clean_query(body)
    client_ip = request.client.host if request.client else "unknown"
    await check_rate_limit(redis, user.id if user else None, client_ip)
    return await guarded_ai_search(
        db,
        redis,
        settings,
        llm,
        user.id if user else None,
        client_ip,
        query,
        body.locale,
        body.turnstile_token,
    )


def ndjson_line(payload: dict[str, Any]) -> bytes:
    return (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def event_line(event: Event) -> bytes:
    if event["type"] == "result":
        return ndjson_line({"type": "result", "response": event["response"].model_dump(mode="json")})
    return ndjson_line(event)


async def ndjson_events(first: Event, rest: AsyncIterator[Event]) -> AsyncIterator[bytes]:
    """One JSON object per line: `step` events as the work happens, then one `result`, or one
    `error` (and the failed step marked) when a step raised."""
    running: str | None = None

    def track(event: Event) -> None:
        nonlocal running
        if event["type"] == "step":
            running = event["step"] if event["status"] == "running" else None

    track(first)
    yield event_line(first)
    try:
        async for event in rest:
            track(event)
            yield event_line(event)
    except AppError as exc:
        if running is not None:
            yield ndjson_line(
                {
                    "type": "step",
                    "step": running,
                    "status": "error",
                    "code": exc.code,
                    "message": exc.message,
                }
            )
        yield ndjson_line(
            {
                "type": "error",
                "error": {"code": exc.code, "message": exc.message, "details": exc.details or {}},
            }
        )
    except Exception:
        log.exception("ai_search_stream_failed")
        message = "The search failed."
        if running is not None:
            yield ndjson_line(
                {
                    "type": "step",
                    "step": running,
                    "status": "error",
                    "code": "internal_error",
                    "message": message,
                }
            )
        yield ndjson_line(
            {"type": "error", "error": {"code": "internal_error", "message": message, "details": {}}}
        )


@router.post("/stream")
async def ai_search_stream_endpoint(
    body: AiSearchRequest,
    request: Request,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    settings: Annotated[AiSettings, Depends(get_ai_settings)],
    llm: Annotated[LLMClient, Depends(configured_search_llm)],
) -> StreamingResponse:
    """The same answer as `POST /ai-search`, as NDJSON: the steps the search really takes, one
    line each (`{"type":"step","step":...,"status":"running"|"done"|"error"}`), then a line
    `{"type":"result","response":...}` with the usual response, or `{"type":"error","error":...}`.

    The checks that refuse a search (bad question, hourly limit, bot check, daily limit, missing
    provider key) answer with the usual error status and body before the stream starts.
    """
    query = clean_query(body)
    client_ip = request.client.host if request.client else "unknown"
    await check_rate_limit(redis, user.id if user else None, client_ip)
    events = guarded_ai_search_events(
        db,
        redis,
        settings,
        llm,
        user.id if user else None,
        client_ip,
        query,
        body.locale,
        body.turnstile_token,
    )
    # Pulling the first event runs the checks, so a refusal is a normal error response.
    first = await anext(events)
    return StreamingResponse(
        ndjson_events(first, events),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
