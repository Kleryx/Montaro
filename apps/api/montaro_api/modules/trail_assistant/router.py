"""POST /api/v1/trails/{slug}/ask: a question about one trail, answered from its page's facts."""

from typing import Annotated

from fastapi import APIRouter, Depends
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.ai_search.llm import LLMClient
from montaro_api.modules.ai_search.router import configured_llm
from montaro_api.modules.trail_assistant.schemas import (
    MAX_QUESTION,
    MIN_QUESTION,
    AskRequest,
    AskResponse,
)
from montaro_api.modules.trail_assistant.service import ask, check_rate_limit
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(prefix="/trails", tags=["trail-assistant"])


@router.post(
    "/{slug}/ask",
    response_model=AskResponse,
    responses={
        401: {"description": "unauthorized"},
        429: {"description": "rate_limited"},
        502: {"description": "provider_unavailable"},
        503: {"description": "provider_not_configured"},
    },
)
async def ask_endpoint(
    slug: str,
    body: AskRequest,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    llm: Annotated[LLMClient, Depends(configured_llm)],
) -> AskResponse:
    question = " ".join(body.question.split())
    if len(question) < MIN_QUESTION:
        raise AppError(
            "question_too_short", 422, "The question is too short.", {"min": MIN_QUESTION}
        )
    if len(question) > MAX_QUESTION:
        raise AppError("question_too_long", 422, "The question is too long.", {"max": MAX_QUESTION})
    trail = await get_active_trail_by_slug(db, slug)
    await check_rate_limit(redis, user.id)
    return await ask(db, llm, trail, question, body.locale)
