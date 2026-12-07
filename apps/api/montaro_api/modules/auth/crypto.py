"""Password hashing (argon2id), the common-password list and random tokens."""

import base64
import hashlib
import secrets
from functools import lru_cache
from pathlib import Path

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

COMMON_PASSWORDS_FILE = Path(__file__).parent / "data" / "common-passwords.txt"
MIN_PASSWORD = 10
MAX_PASSWORD = 128
TOKEN_BYTES = 32

_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
# Verified when the e-mail is unknown, so a wrong address takes as long as a wrong password.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def burn_password_check(password: str) -> None:
    """Spends the same time as a real check; used when there is no account."""
    verify_password(None, password)


@lru_cache
def common_passwords() -> frozenset[str]:
    lines = COMMON_PASSWORDS_FILE.read_text(encoding="utf-8").splitlines()
    return frozenset(
        line.strip().lower() for line in lines if line.strip() and not line.startswith("#")
    )


def is_weak_password(password: str) -> bool:
    return (
        not MIN_PASSWORD <= len(password) <= MAX_PASSWORD or password.lower() in common_passwords()
    )


def new_token() -> str:
    """32 random bytes, base64url without padding. Only its SHA-256 is stored."""
    return base64.urlsafe_b64encode(secrets.token_bytes(TOKEN_BYTES)).rstrip(b"=").decode()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()
