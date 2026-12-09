"""Settings of the Suunto integration (`MONTARO_INTEGRATIONS_SUUNTO_*`).

Without the client id, client secret and subscription key the provider is disabled
(`enabled: false`, `503`). Access to the Suunto API needs the partner approval (#60).
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class SuuntoSettings(BaseSettings):
    model_config = module_settings_config("integrations_suunto")

    client_id: str | None = None
    client_secret: str | None = None
    # Product subscription key of the Suunto API portal, sent as `Ocp-Apim-Subscription-Key`.
    subscription_key: str | None = None
    # Secret that Suunto sends back in the `Authorization` header of each notification; without
    # it every webhook is rejected (the manual sync still works).
    webhook_secret: str | None = None
    # Overridable for tests; defaults are the public Suunto addresses. To verify with the
    # documentation received at approval.
    authorize_url: str = "https://cloudapi-oauth.suunto.com/oauth/authorize"
    token_url: str = "https://cloudapi-oauth.suunto.com/oauth/token"
    api_url: str = "https://cloudapi.suunto.com"


@lru_cache
def get_suunto_settings() -> SuuntoSettings:
    return SuuntoSettings()
