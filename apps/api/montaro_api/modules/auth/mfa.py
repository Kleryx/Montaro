"""Two-step verification: setup, enabling, the second login step and disabling.

The secret waits for confirmation in Redis, encrypted with Fernet, for 10 minutes. Wrong codes
(login, enabling and disabling together) are limited per account: five in 15 minutes give `429`.
"""

import uuid

from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.auth import crypto, totp
from montaro_api.modules.auth.schema import RECOVERY_CODES

PENDING_TTL_S = 10 * 60
MFA_TOKEN_TTL_S = 5 * 60
FAILURE_LIMIT = 5
FAILURE_WINDOW_S = 15 * 60


def is_enabled(user: Document) -> bool:
    return user.get("totp_enabled_at") is not None and bool(user.get("totp_secret_encrypted"))


def _pending_key(user_id: uuid.UUID) -> str:
    return f"auth:totp_pending:{user_id}"


def _failure_key(user_id: uuid.UUID) -> str:
    return f"auth:mfa_fail:{user_id}"


def _mfa_token_key(token: str) -> str:
    return f"auth:mfa_token:{crypto.token_hash(token).hex()}"


def invalid_code() -> AppError:
    return AppError("invalid_code", 400, "The code is not valid.")


async def check_attempts_allowed(redis: Redis, user_id: uuid.UUID) -> None:
    key = _failure_key(user_id)
    if int(await redis.get(key) or 0) >= FAILURE_LIMIT:
        retry = max(int(await redis.ttl(key)), 1)
        raise AppError(
            "rate_limited", 429, "Too many wrong codes.", headers={"Retry-After": str(retry)}
        )


async def record_failure(redis: Redis, user_id: uuid.UUID) -> None:
    key = _failure_key(user_id)
    if await redis.incr(key) == 1:
        await redis.expire(key, FAILURE_WINDOW_S)


async def setup(db: Database, redis: Redis, user: Document) -> dict[str, str]:
    """A new secret, kept (encrypted) for 10 minutes until `enable` confirms it."""
    if is_enabled(user):
        raise AppError("totp_already_enabled", 409, "Two-step verification is already on.")
    secret = totp.new_secret()
    await redis.set(_pending_key(user["_id"]), totp.encrypt_secret(secret), ex=PENDING_TTL_S)
    return {"secret": secret, "otpauth_url": totp.otpauth_url(secret, user["email"])}


async def enable(db: Database, redis: Redis, user: Document, code: str) -> list[str]:
    """Turns two-step verification on if `code` matches the pending secret; returns the ten
    recovery codes, which are never shown again (only their hashes are stored)."""
    if is_enabled(user):
        raise AppError("totp_already_enabled", 409, "Two-step verification is already on.")
    await check_attempts_allowed(redis, user["_id"])
    pending = await redis.get(_pending_key(user["_id"]))
    if not pending:
        raise AppError("totp_setup_expired", 400, "Start the setup again.")
    secret = totp.decrypt_secret(pending)
    if not totp.verify_code(secret, code.strip().replace(" ", "")):
        await record_failure(redis, user["_id"])
        raise invalid_code()
    codes = totp.new_recovery_codes()
    now = m.now()
    await db[RECOVERY_CODES].delete_many({"user_id": user["_id"]})
    await db[RECOVERY_CODES].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_id": user["_id"],
                "code_hash": totp.recovery_hash(c),
                "used_at": None,
                "created_at": now,
            }
            for c in codes
        ]
    )
    await db[m.USERS].update_one(
        {"_id": user["_id"]},
        {
            "$set": m.touch(
                {"totp_secret_encrypted": totp.encrypt_secret(secret), "totp_enabled_at": now}
            )
        },
    )
    await redis.delete(_pending_key(user["_id"]), _failure_key(user["_id"]))
    return codes


async def verify_second_factor(db: Database, redis: Redis, user: Document, code: str) -> None:
    """Accepts a TOTP code or an unused recovery code; any other value is `invalid_code`."""
    await check_attempts_allowed(redis, user["_id"])
    text = code.strip()
    digits = text.replace(" ", "")
    if len(digits) == totp.DIGITS and digits.isascii() and digits.isdigit():
        valid = totp.verify_code(totp.decrypt_secret(user["totp_secret_encrypted"]), digits)
    else:
        used = await db[RECOVERY_CODES].update_one(
            {"user_id": user["_id"], "code_hash": totp.recovery_hash(text), "used_at": None},
            {"$set": {"used_at": m.now()}},
        )
        valid = used.modified_count == 1
    if not valid:
        await record_failure(redis, user["_id"])
        raise invalid_code()
    await redis.delete(_failure_key(user["_id"]))


async def issue_mfa_token(redis: Redis, user_id: uuid.UUID) -> str:
    token = crypto.new_token()
    await redis.set(_mfa_token_key(token), str(user_id), ex=MFA_TOKEN_TTL_S)
    return token


async def user_for_mfa_token(db: Database, redis: Redis, token: str) -> Document:
    raw = await redis.get(_mfa_token_key(token))
    user = None
    if raw:
        user = await db[m.USERS].find_one({"_id": uuid.UUID(str(raw))})
    if user is None or user.get("deleted_at") is not None or not is_enabled(user):
        raise AppError("invalid_mfa_token", 401, "Sign in again.")
    return user


async def consume_mfa_token(redis: Redis, token: str) -> None:
    await redis.delete(_mfa_token_key(token))


async def disable(
    db: Database,
    redis: Redis,
    user: Document,
    code: str,
    password: str | None,
    confirm_email: str | None,
) -> None:
    """Needs the password (or, for an account without one, its e-mail) and a current code."""
    if not is_enabled(user):
        raise AppError("totp_not_enabled", 409, "Two-step verification is not on.")
    await check_attempts_allowed(redis, user["_id"])
    password_hash = user.get("password_hash")
    if password_hash:
        if not password:
            raise AppError("password_required", 422, "Enter your password.")
        confirmed = crypto.verify_password(password_hash, password)
    else:
        if not confirm_email:
            raise AppError("confirm_email_required", 422, "Enter your e-mail address.")
        confirmed = confirm_email.strip().lower() == user["email"].strip().lower()
    if not confirmed:
        await record_failure(redis, user["_id"])
        raise AppError("invalid_credentials", 401, "The password or e-mail is not correct.")
    await verify_second_factor(db, redis, user, code)
    await db[RECOVERY_CODES].delete_many({"user_id": user["_id"]})
    await db[m.USERS].update_one(
        {"_id": user["_id"]},
        {
            "$set": m.touch({"totp_secret_encrypted": None, "totp_enabled_at": None}),
        },
    )
