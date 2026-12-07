"""Provider refresh tokens at rest: Fernet-encrypted with `MONTARO_OAUTH_TOKEN_KEY`.

Nothing here logs a token.
"""

import structlog
from cryptography.fernet import Fernet, InvalidToken

from montaro_api.core.errors import AppError
from montaro_api.modules.oauth.providers import not_configured
from montaro_api.modules.oauth.settings import OAuthSettings

log = structlog.get_logger()


def _fernet(settings: OAuthSettings) -> Fernet:
    if not settings.token_key:
        raise not_configured()
    try:
        return Fernet(settings.token_key.encode())
    except (ValueError, TypeError):
        log.error("oauth_token_key_unusable")
        raise not_configured() from None


def encrypt(settings: OAuthSettings, plain: str) -> str:
    return _fernet(settings).encrypt(plain.encode()).decode()


def decrypt(settings: OAuthSettings, encrypted: str) -> str:
    try:
        return _fernet(settings).decrypt(encrypted.encode()).decode()
    except InvalidToken:
        log.error("oauth_token_undecryptable")
        raise AppError(
            "oauth_token_undecryptable", 500, "A stored provider token cannot be decrypted."
        ) from None
