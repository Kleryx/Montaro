"""Auth settings, read from `MONTARO_AUTH_*` environment variables.

Without `MONTARO_AUTH_TOTP_KEY` two-step verification answers `503 provider_not_configured`;
nothing is guessed and no secret is stored in the clear.
"""

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class AuthSettings(BaseSettings):
    model_config = module_settings_config("auth")

    # A Fernet key (32 url-safe base64 bytes) that encrypts the TOTP secrets.
    totp_key: str | None = None


def get_auth_settings() -> AuthSettings:
    return AuthSettings()
