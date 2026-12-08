"""Settings of the integrations module (`MONTARO_INTEGRATIONS_*`).

Each provider reads its own client id and secret in its own module. Without the token key nothing
can be stored, so every connection attempt answers `503 provider_not_configured`.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class IntegrationsSettings(BaseSettings):
    model_config = module_settings_config("integrations")

    # Fernet key (urlsafe base64, 32 bytes) that encrypts access and refresh tokens at rest.
    token_key: str | None = None
    # Public base URL of the API, used to build the callback address behind a proxy.
    public_api_url: str | None = None


@lru_cache
def get_integrations_settings() -> IntegrationsSettings:
    return IntegrationsSettings()
