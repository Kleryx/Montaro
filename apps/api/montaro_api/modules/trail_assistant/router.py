"""POST /api/v1/trails/{slug}/ask: a question about one trail, answered from its page's facts."""

from typing import Annotated

from fastapi import APIRouter, Depends
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.ai_search import budget
from montaro_api.modules.ai_search.llm import LLMClient
from montaro_api.modules.ai_search.router import configured_llm
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings
from montaro_api.modules.entitlements import service as entitlements
from montaro_api.modules.trail_assistant.schemas import (
    MAX_QUESTION,
    MIN_QUESTION,
    AskRequest,
    AskResponse,
)
from montaro_api.modules.trail_assistant.service import ask, check_rate_limit, is_safety_question
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(prefix="/trails", tags=["trail-assistant"])

# Questions per day of the caller's plan (`entitlements/plans.py`).
LIMIT_NAME = "ai_assistant_per_day"


@router.post(
    "/{slug}/ask",
    response_model=AskResponse,
    responses={
        401: {"description": "unauthorized"},
        429: {"description": "rate_limited or plan_limit_reached"},
        502: {"description": "provider_unavailable"},
        503: {"description": "provider_not_configured or ai_budget_exhausted"},
    },
)
async def ask_endpoint(
    slug: str,
    body: AskRequest,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    llm: Annotated[LLMClient, Depends(configured_llm)],
    settings: Annotated[AiSettings, Depends(get_ai_settings)],
) -> AskResponse:
    question = " ".join(body.question.split())
    if len(question) < MIN_QUESTION:
        raise AppError(
            "question_too_short", 422, "The question is too short.", {"min": MIN_QUESTION}
        )
    if len(question) > MAX_QUESTION:
        raise AppError("question_too_long", 422, "The question is too long.", {"max": MAX_QUESTION})
    trail = await get_active_trail_by_slug(db, slug)
    if is_safety_question(question):
        # The fixed safety answer never reaches the model, so it is never limited or blocked.
        return await ask(db, llm, trail, question, body.locale)
    await check_rate_limit(redis, user.id)
    if await budget.is_exhausted(redis, settings):
        raise budget.budget_exhausted_error()
    ent = await entitlements.entitlements_of(db, user.id)
    await entitlements.consume(redis, ent, LIMIT_NAME, str(user.id))

    async def record(usage: object) -> None:
        await budget.record_call(redis, settings, usage)

    return await ask(db, llm, trail, question, body.locale, record)
