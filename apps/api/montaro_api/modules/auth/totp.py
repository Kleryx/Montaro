"""TOTP (RFC 6238: HMAC-SHA1, 6 digits, 30 s), Fernet encryption and recovery codes."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote, urlencode

from cryptography.fernet import Fernet, InvalidToken

from montaro_api.core.errors import AppError
from montaro_api.modules.auth.settings import get_auth_settings

ISSUER = "Montaro"
STEP_S = 30
DIGITS = 6
SECRET_BYTES = 20
TOLERANCE_STEPS = 1
RECOVERY_COUNT = 10
RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # no look-alike characters
RECOVERY_GROUPS = 3
RECOVERY_GROUP_LEN = 4


def now() -> float:
    """Seconds since the epoch; a single place for tests to replace."""
    return time.time()


def new_secret() -> str:
    """160 random bits as base32 without padding (what authenticator apps expect)."""
    return base64.b32encode(secrets.token_bytes(SECRET_BYTES)).decode().rstrip("=")


def code_at(secret: str, step: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def verify_code(secret: str, code: str, at: float | None = None) -> bool:
    """True when `code` matches the current 30-second step or one step before or after it."""
    if len(code) != DIGITS or not code.isascii() or not code.isdigit():
        return False
    current = int((now() if at is None else at) // STEP_S)
    matched = False
    for step in range(current - TOLERANCE_STEPS, current + TOLERANCE_STEPS + 1):
        # Every step is compared, so the time taken does not show which one matched.
        matched |= hmac.compare_digest(code_at(secret, step), code)
    return matched


def otpauth_url(secret: str, account: str) -> str:
    label = quote(f"{ISSUER}:{account}", safe="")
    query = urlencode(
        {
            "secret": secret,
            "issuer": ISSUER,
            "algorithm": "SHA1",
            "digits": DIGITS,
            "period": STEP_S,
        }
    )
    return f"otpauth://totp/{label}?{query}"


def not_configured() -> AppError:
    return AppError(
        "provider_not_configured", 503, "Two-step verification is not configured on this server."
    )


def _fernet() -> Fernet:
    key = get_auth_settings().totp_key
    if not key:
        raise not_configured()
    try:
        return Fernet(key.encode())
    except ValueError as exc:  # not 32 url-safe base64 bytes
        raise not_configured() from exc


def encrypt_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def decrypt_secret(token: str | bytes) -> str:
    raw = token.encode() if isinstance(token, str) else token
    try:
        return _fernet().decrypt(raw).decode()
    except InvalidToken as exc:
        raise AppError("internal_error", 500, "The stored secret cannot be read.") from exc


def new_recovery_codes() -> list[str]:
    """Ten one-time codes such as `k3m9-q7xz-b2ft` (about 59 bits each)."""
    codes: set[str] = set()
    while len(codes) < RECOVERY_COUNT:
        groups = [
            "".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(RECOVERY_GROUP_LEN))
            for _ in range(RECOVERY_GROUPS)
        ]
        codes.add("-".join(groups))
    return sorted(codes)


def normalize_recovery_code(code: str) -> str:
    return "".join(ch for ch in code.lower() if ch.isalnum())


def recovery_hash(code: str) -> bytes:
    return hashlib.sha256(normalize_recovery_code(code).encode()).digest()
