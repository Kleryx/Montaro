"""Settings of the Wahoo integration (`MONTARO_INTEGRATIONS_WAHOO_*`).

Without the client id and secret the provider is disabled (`enabled: false`, `503`).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class WahooSettings(BaseSettings):
    model_config = module_settings_config("integrations_wahoo")

    client_id: str | None = None
    client_secret: str | None = None
    # Secret value Wahoo sends as `webhook_token` in every webhook body (set in the Wahoo
    # developer portal); a webhook without it is rejected.
    webhook_token: str | None = None
    # Overridable for the sandbox; defaults are the public Wahoo Cloud API addresses.
    api_url: str = "https://api.wahooligan.com"
    scopes: str = "user_read workouts_read"


@lru_cache
def get_wahoo_settings() -> WahooSettings:
    return WahooSettings()
