"""Settings of the Strava integration (`MONTARO_INTEGRATIONS_STRAVA_*`).

Without the client id and secret the provider is `enabled: false` and every call answers
`503 provider_not_configured`.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class StravaSettings(BaseSettings):
    model_config = module_settings_config("integrations_strava")

    client_id: str | None = None
    client_secret: str | None = None
    # Shared secret of the webhook: Strava sends it back in the subscription handshake
    # (`hub.verify_token`) and it is part of the callback address, because Strava does not sign
    # the events it delivers.
    webhook_verify_token: str | None = None


@lru_cache
def get_strava_settings() -> StravaSettings:
    return StravaSettings()
