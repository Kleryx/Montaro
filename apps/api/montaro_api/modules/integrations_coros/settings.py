"""Settings of the COROS integration (`MONTARO_INTEGRATIONS_COROS_*`).

COROS API access is granted to partners only. Without the client id and secret the provider is
disabled (`enabled: false`, `503 provider_not_configured`).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class CorosSettings(BaseSettings):
    model_config = module_settings_config("integrations_coros")

    client_id: str | None = None
    client_secret: str | None = None
    # Overridable (partner or test environment); the default is the public COROS Open API address.
    api_url: str = "https://open.coros.com"


@lru_cache
def get_coros_settings() -> CorosSettings:
    return CorosSettings()
