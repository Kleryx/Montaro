"""Settings of the Garmin integration (`MONTARO_INTEGRATIONS_GARMIN_*`).

Without the client id and secret the provider is disabled (`enabled: false`, `503`). Access to
the Garmin Connect Developer Program needs Garmin's approval (#59).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class GarminSettings(BaseSettings):
    model_config = module_settings_config("integrations_garmin")

    client_id: str | None = None
    client_secret: str | None = None
    # Shared secret that is part of the address registered with Garmin for the ping
    # notifications (`?token=...`): Garmin does not sign them, so a request without it is rejected.
    webhook_token: str | None = None
    # Overridable for tests; defaults are the public Garmin addresses. To verify with the
    # official documentation once access is approved.
    api_url: str = "https://apis.garmin.com"
    authorize_url: str = "https://connect.garmin.com/oauth2Confirm"
    token_url: str = "https://diauth.garmin.com/di-oauth2-service/oauth/token"


@lru_cache
def get_garmin_settings() -> GarminSettings:
    return GarminSettings()
