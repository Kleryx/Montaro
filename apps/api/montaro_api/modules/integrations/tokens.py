"""Provider tokens at rest: Fernet-encrypted with `MONTARO_INTEGRATIONS_TOKEN_KEY`.

Nothing here logs a token.
"""

import structlog
from cryptography.fernet import Fernet, InvalidToken

from montaro_api.core.errors import AppError
from montaro_api.modules.integrations.settings import IntegrationsSettings

log = structlog.get_logger()


def not_configured() -> AppError:
    return AppError(
        "provider_not_configured", 503, "This integration is not configured on this server."
    )


def _fernet(settings: IntegrationsSettings) -> Fernet:
    if not settings.token_key:
        raise not_configured()
    try:
        return Fernet(settings.token_key.encode())
    except (ValueError, TypeError):
        log.error("integrations_token_key_unusable")
        raise not_configured() from None


def encrypt(settings: IntegrationsSettings, plain: str) -> str:
    return _fernet(settings).encrypt(plain.encode()).decode()


def decrypt(settings: IntegrationsSettings, encrypted: str) -> str:
    try:
        return _fernet(settings).decrypt(encrypted.encode()).decode()
    except InvalidToken:
        log.error("integrations_token_undecryptable")
        raise AppError(
            "integration_token_undecryptable", 500, "A stored provider token cannot be decrypted."
        ) from None
