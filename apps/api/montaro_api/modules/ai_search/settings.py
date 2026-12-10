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

    # AI search uses a small, cheap model of its own; the assistant keeps `model`. Not every model
    # accepts `effort`, so it has its own setting (`None` leaves the field out).
    search_model: str = "claude-haiku-4-5"
    search_effort: Literal["low", "medium", "high"] | None = None

    # Daily cost ceiling of the whole app, in lei (`MONTARO_AI_DAILY_BUDGET_LEI`). Every call adds
    # its estimated cost from the tokens the provider reports, priced with the two settings below
    # (lei per million tokens). Without a budget there is no ceiling; without prices the cost of a
    # call is unknown, so nothing is added (a warning is logged). The owner sets all three.
    daily_budget_lei: float | None = None
    input_price_lei_per_mtok: float | None = None
    output_price_lei_per_mtok: float | None = None

    # How long the answer to an identical (normalized) question is reused, in seconds.
    cache_ttl_s: int = 24 * 3600

    # Cloudflare Turnstile on AI search without an account. Without the secret the check is off
    # and only the per-IP limit applies; the API says so (`GET /ai-search/quota`).
    turnstile_secret_key: SecretStr | None = None
    turnstile_site_key: str | None = None

    @property
    def turnstile_configured(self) -> bool:
        key = self.turnstile_secret_key
        return key is not None and bool(key.get_secret_value()) and bool(self.turnstile_site_key)


@lru_cache
def get_ai_settings() -> AiSettings:
    return AiSettings()
