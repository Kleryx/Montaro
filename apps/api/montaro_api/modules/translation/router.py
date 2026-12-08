"""POST /api/v1/translate: on request, translate a visible review, report, question or answer."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.ratelimit import rate_limit
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.ai_search.llm import LLMClient, LLMNotConfiguredError, llm_client
from montaro_api.modules.ai_search.settings import AiSettings, get_ai_settings
from montaro_api.modules.translation import service
from montaro_api.modules.translation.schemas import TranslateRequest, TranslateResponse

router = APIRouter(tags=["translation"])


def translation_llm(settings: Annotated[AiSettings, Depends(get_ai_settings)]) -> LLMClient | None:
    """The language-model client, or `None` without an API key (cached translations still work)."""
    try:
        return llm_client(settings)
    except LLMNotConfiguredError:
        return None


@router.post(
    "/translate",
    response_model=TranslateResponse,
    dependencies=[Depends(rate_limit("translate", service.LIMIT_PER_HOUR, service.WINDOW_S))],
)
async def translate(
    body: TranslateRequest,
    db: Annotated[Database, Depends(get_db)],
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    llm: Annotated[LLMClient | None, Depends(translation_llm)],
) -> TranslateResponse:
    text, provider, cached = await service.translate(
        db, llm, body.target_type, body.target_id, body.to
    )
    return TranslateResponse(text=text, provider=provider, cached=cached)
