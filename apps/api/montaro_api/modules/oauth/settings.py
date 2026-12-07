"""OAuth settings, read from `MONTARO_OAUTH_*` environment variables.

A provider without its settings answers `503 provider_not_configured`; nothing is guessed.
"""

import json
from functools import lru_cache
from typing import Annotated, Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode

from montaro_api.core.config import module_settings_config


class OAuthSettings(BaseSettings):
    model_config = module_settings_config("oauth")

    google_client_id: str | None = None
    google_client_secret: str | None = None
    # Extra client IDs whose ID tokens are accepted from the mobile apps (comma-separated list).
    google_mobile_client_ids: Annotated[list[str], NoDecode] = []

    # Sign in with Apple: the Services ID is the web client, the bundle ID is the audience of the
    # mobile identity tokens; the team ID, key ID and private key sign the web client secret.
    apple_service_id: str | None = None
    apple_bundle_id: str | None = None
    apple_team_id: str | None = None
    apple_key_id: str | None = None
    apple_private_key: str | None = None

    # Fernet key (urlsafe base64, 32 bytes) that encrypts the provider refresh tokens at rest.
    token_key: str | None = None

    # Public base URL of the API, used to build the callback address. Without it the address of
    # the request is used, which is wrong behind a proxy that does not forward the host.
    public_api_url: str | None = None

    @field_validator("google_mobile_client_ids", mode="before")
    @classmethod
    def split_list(cls, value: Any) -> Any:
        if isinstance(value, str):
            text = value.strip()
            if text.startswith("["):
                return json.loads(text)
            return [part.strip() for part in text.split(",") if part.strip()]
        return value


@lru_cache
def get_oauth_settings() -> OAuthSettings:
    return OAuthSettings()
