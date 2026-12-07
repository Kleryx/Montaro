"""Language-model settings, read from `MONTARO_AI_*` environment variables.

They are shared by every module that calls a language model (AI search, translations, the
assistant). Without `MONTARO_AI_API_KEY` the features answer `503 provider_not_configured`.
"""

from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class AiSettings(BaseSettings):
    model_config = module_settings_config("ai")

    api_key: SecretStr | None = None
    model: str = "claude-opus-5-5"
    base_url: str = "https://api.anthropic.com"
    timeout_s: float = 15.0
    # Thinking depth; `None` leaves the field out for models that do not accept it.
    effort: Literal["low", "medium", "high"] | None = "low"


@lru_cache
def get_ai_settings() -> AiSettings:
    return AiSettings()
