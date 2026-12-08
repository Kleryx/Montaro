"""Settings of the Polar AccessLink integration (`MONTARO_INTEGRATIONS_POLAR_*`).

Without the client id and secret the provider is disabled (`enabled: false`, `503`).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class PolarSettings(BaseSettings):
    model_config = module_settings_config("integrations_polar")

    client_id: str | None = None
    client_secret: str | None = None
    # `signature_secret_key` returned by Polar when the webhook is created; without it every
    # webhook is rejected (the manual sync still works).
    webhook_secret: str | None = None
    authorize_url: str = "https://flow.polar.com/oauth2/authorization"
    token_url: str = "https://polarremote.com/v2/oauth2/token"
    api_url: str = "https://www.polaraccesslink.com/v3"


@lru_cache
def get_polar_settings() -> PolarSettings:
    return PolarSettings()
