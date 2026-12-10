"""POST /api/v1/ai-search: a question in words, answered with filters and trails from Montaro."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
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
from montaro_api.modules.ai_search.service import check_rate_limit, current_quota, guarded_ai_search
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings

router = APIRouter(prefix="/ai-search", tags=["ai-search"])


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
    query = " ".join(body.query.split())
    if len(query) < MIN_QUERY:
        raise AppError("query_too_short", 422, "The question is too short.", {"min": MIN_QUERY})
    if len(query) > MAX_QUERY:
        raise AppError("query_too_long", 422, "The question is too long.", {"max": MAX_QUERY})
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
