"""Accounts, sessions and e-mail tokens. Nothing here logs e-mail addresses, passwords or tokens."""

import hashlib
import uuid
from datetime import datetime, timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.schema import EMAIL_TOKENS, SESSIONS

SESSION_TTL = timedelta(days=30)
TOUCH_INTERVAL = timedelta(minutes=5)
VERIFY_TTL = timedelta(hours=24)
RESET_TTL = timedelta(hours=1)
LOGIN_FAILURES = 5
LOGIN_WINDOW_S = 15 * 60
RESEND_LIMIT = 3
RESEND_WINDOW_S = 3600
FORGOT_LIMIT = 5
FORGOT_WINDOW_S = 3600
USER_AGENT_MAX = 200

SUBJECTS = {
    "verify_email": {"ro": "Confirmă adresa de e-mail", "en": "Confirm your e-mail address"},
    "already_registered": {
        "ro": "Ai deja un cont Muntaro",
        "en": "You already have a Muntaro account",
    },
    "reset_password": {"ro": "Resetează parola Muntaro", "en": "Reset your Muntaro password"},
    "password_changed": {"ro": "Parola ta a fost schimbată", "en": "Your password was changed"},
    "no_password_account": {
        "ro": "Contul tău Muntaro nu are parolă",
        "en": "Your Muntaro account has no password",
    },
}


def email_key(email: str) -> str:
    """A stable, non-reversible key for counters, so no address is written to Redis."""
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()[:32]


def weak_password() -> AppError:
    return AppError(
        "weak_password",
        422,
        "The password is too weak.",
        {"min_length": crypto.MIN_PASSWORD, "max_length": crypto.MAX_PASSWORD},
    )


async def send_template(to: str, name: str, locale: str, context: dict[str, Any]) -> None:
    html, text = render_email("auth", name, locale, context)
    await send_email(to, SUBJECTS[name][locale], html, text)


async def issue_token(db: Database, user_id: uuid.UUID, purpose: str, ttl: timedelta) -> str:
    """A new token; earlier unused tokens of the same purpose stop working."""
    now = m.now()
    await db[EMAIL_TOKENS].update_many(
        {"user_id": user_id, "purpose": purpose, "used_at": None}, {"$set": {"used_at": now}}
    )
    token = crypto.new_token()
    await db[EMAIL_TOKENS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "purpose": purpose,
            "token_hash": crypto.token_hash(token),
            "new_email": None,
            "expires_at": now + ttl,
            "used_at": None,
        }
    )
    return token


async def send_verification(db: Database, user: Document, web_url: str) -> None:
    token = await issue_token(db, user["_id"], "verify_email", VERIFY_TTL)
    link = f"{web_url.rstrip('/')}/verify-email?token={token}"
    await send_template(user["email"], "verify_email", user["locale"], {"link": link, "hours": 24})


async def register(
    db: Database,
    web_url: str,
    email: str,
    password: str,
    display_name: str,
    locale: str,
    terms_version: str,
) -> None:
    """Creates the account (or refreshes an unverified one) and sends the right e-mail.

    The caller answers 202 in every case, so the response never tells whether the address has an
    account.
    """
    if crypto.is_weak_password(password):
        raise weak_password()
    email = email.strip()
    existing = await db[m.USERS].find_one({"email_lower": email.lower()})
    fields = {
        "password_hash": crypto.hash_password(password),
        "display_name": display_name.strip(),
        "locale": locale,
        "terms_version": terms_version,
        "terms_accepted_at": m.now(),
    }
    if existing and existing.get("email_verified_at") is not None:
        await send_template(
            existing["email"], "already_registered", existing["locale"], {"web_url": web_url}
        )
        return
    if existing:
        # Unverified: whoever controls the mailbox may claim it, so the details are replaced.
        await db[m.USERS].update_one({"_id": existing["_id"]}, {"$set": m.touch(fields)})
        await send_verification(db, {**existing, **fields}, web_url)
        return
    user = m.new_document(m.USERS, email=email, **fields)
    try:
        await db[m.USERS].insert_one(user)
    except DuplicateKeyError:
        return  # registered at the same moment: the other request sends the e-mail
    await send_verification(db, user, web_url)


async def verify_email(db: Database, token: str) -> Document:
    """Marks the address as verified and returns the user."""
    now = m.now()
    row = await db[EMAIL_TOKENS].find_one(
        {"token_hash": crypto.token_hash(token), "purpose": "verify_email"}
    )
    if row is None or row["used_at"] is not None:
        raise AppError("invalid_token", 400, "The link is not valid.")
    if row["expires_at"] <= now:
        raise AppError("token_expired", 410, "The link has expired.")
    claimed = await db[EMAIL_TOKENS].update_one(
        {"_id": row["_id"], "used_at": None}, {"$set": {"used_at": now}}
    )
    if claimed.modified_count != 1:
        raise AppError("invalid_token", 400, "The link is not valid.")
    await db[m.USERS].update_one(
        {"_id": row["user_id"], "email_verified_at": None},
        {"$set": m.touch({"email_verified_at": now})},
    )
    user = await db[m.USERS].find_one({"_id": row["user_id"]})
    if user is None:
        raise AppError("invalid_token", 400, "The link is not valid.")
    return user


async def resend_verification(db: Database, redis: Redis, web_url: str, email: str) -> None:
    key = f"auth:resend:{email_key(email)}"
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, RESEND_WINDOW_S)
    if count > RESEND_LIMIT:
        return
    user = await db[m.USERS].find_one({"email_lower": email.strip().lower()})
    if user is not None and user.get("email_verified_at") is None:
        await send_verification(db, user, web_url)


# --- password reset --------------------------------------------------------------------------


def invalid_token() -> AppError:
    return AppError("invalid_token", 400, "The link is not valid.")


def utc_text(moment: datetime, locale: str) -> str:
    """The time shown in e-mails. Always UTC and labelled, so it needs no time-zone database."""
    pattern = "%d.%m.%Y %H:%M" if locale == "ro" else "%Y-%m-%d %H:%M"
    return f"{moment.strftime(pattern)} UTC"


async def check_forgot_allowed(redis: Redis, ip: str) -> None:
    """At most 5 requests per hour per IP; the sixth gets `429`. Every request counts."""
    key = f"auth:forgot:{ip}"
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, FORGOT_WINDOW_S)
    if count > FORGOT_LIMIT:
        retry = max(int(await redis.ttl(key)), 1)
        raise AppError(
            "rate_limited", 429, "Too many requests.", headers={"Retry-After": str(retry)}
        )


async def forgot_password(db: Database, redis: Redis, web_url: str, email: str, ip: str) -> None:
    """Sends the reset e-mail (or the "no password" one). The caller answers 204 in every case.

    Only verified, not deleted accounts get an e-mail; for any other address nothing is sent and
    nothing is stored.
    """
    await check_forgot_allowed(redis, ip)
    user = await db[m.USERS].find_one({"email_lower": email.strip().lower()})
    if user is None or user.get("deleted_at") is not None or user.get("email_verified_at") is None:
        return
    if not user.get("password_hash"):
        await send_template(user["email"], "no_password_account", user["locale"], {})
        return
    token = await issue_token(db, user["_id"], "reset_password", RESET_TTL)
    link = f"{web_url.rstrip('/')}/reset-password?token={token}"
    expires_at = utc_text(m.now() + RESET_TTL, user["locale"])
    await send_template(
        user["email"], "reset_password", user["locale"], {"link": link, "expires_at": expires_at}
    )


async def reset_password(db: Database, token: str, password: str) -> None:
    """Sets a new password with a reset token, revokes every session, then tells the owner.

    A weak password is refused before the token is used, so the person can try again with the
    same link.
    """
    now = m.now()
    row = await db[EMAIL_TOKENS].find_one(
        {"token_hash": crypto.token_hash(token), "purpose": "reset_password"}
    )
    if row is None or row["used_at"] is not None:
        raise invalid_token()
    if row["expires_at"] <= now:
        raise AppError("token_expired", 410, "The link has expired.")
    user = await db[m.USERS].find_one({"_id": row["user_id"]})
    if user is None or user.get("deleted_at") is not None:
        raise invalid_token()
    if crypto.is_weak_password(password):
        raise weak_password()
    claimed = await db[EMAIL_TOKENS].update_one(
        {"_id": row["_id"], "used_at": None}, {"$set": {"used_at": now}}
    )
    if claimed.modified_count != 1:
        raise invalid_token()
    await db[m.USERS].update_one(
        {"_id": user["_id"]}, {"$set": m.touch({"password_hash": crypto.hash_password(password)})}
    )
    await revoke_all_sessions(db, user["_id"])
    await send_template(user["email"], "password_changed", user["locale"], {})


# --- login -----------------------------------------------------------------------------------


def _failure_key(email: str, ip: str) -> str:
    return f"auth:login_fail:{email_key(email)}:{ip}"


async def check_login_allowed(redis: Redis, email: str, ip: str) -> None:
    key = _failure_key(email, ip)
    failures = int(await redis.get(key) or 0)
    if failures >= LOGIN_FAILURES:
        retry = max(int(await redis.ttl(key)), 1)
        raise AppError(
            "rate_limited", 429, "Too many failed attempts.", headers={"Retry-After": str(retry)}
        )


async def record_login_failure(redis: Redis, email: str, ip: str) -> None:
    key = _failure_key(email, ip)
    if await redis.incr(key) == 1:
        await redis.expire(key, LOGIN_WINDOW_S)


def ban_error(user: Document) -> AppError:
    until: datetime = user["banned_until"]
    return AppError(
        "account_banned",
        403,
        "This account is suspended.",
        {"until": until.isoformat().replace("+00:00", "Z")},
    )


def is_banned(user: Document) -> bool:
    until = user.get("banned_until")
    return until is not None and until > m.now()


async def authenticate(db: Database, redis: Redis, email: str, password: str, ip: str) -> Document:
    """The verified, not-banned user for these credentials, or an error.

    A wrong password and an unknown address give the same `401 invalid_credentials`, and take the
    same time. Five failures in 15 minutes for the same address and IP block further attempts.
    """
    await check_login_allowed(redis, email, ip)
    user = await db[m.USERS].find_one({"email_lower": email.strip().lower()})
    if user is None or user.get("deleted_at") is not None:
        crypto.burn_password_check(password)
        valid = False
    else:
        valid = crypto.verify_password(user.get("password_hash"), password)
    if not valid or user is None:
        await record_login_failure(redis, email, ip)
        raise AppError("invalid_credentials", 401, "Invalid e-mail or password.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Confirm your e-mail address first.")
    if is_banned(user):
        raise ban_error(user)
    await redis.delete(_failure_key(email, ip))
    return user


# --- sessions --------------------------------------------------------------------------------


async def create_session(
    db: Database, user_id: uuid.UUID, user_agent: str | None, ip_prefix: str | None
) -> str:
    """A new session; returns the secret token (only its hash is stored)."""
    now = m.now()
    token = crypto.new_token()
    await db[SESSIONS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "token_hash": crypto.token_hash(token),
            "created_at": now,
            "last_seen_at": now,
            "expires_at": now + SESSION_TTL,
            "user_agent": (user_agent or "")[:USER_AGENT_MAX] or None,
            "ip_prefix": ip_prefix,
            "revoked_at": None,
        }
    )
    return token


async def revoke_session(db: Database, token: str) -> None:
    await db[SESSIONS].update_one(
        {"token_hash": crypto.token_hash(token), "revoked_at": None},
        {"$set": {"revoked_at": m.now()}},
    )


async def revoke_all_sessions(db: Database, user_id: uuid.UUID) -> None:
    await db[SESSIONS].update_many(
        {"user_id": user_id, "revoked_at": None}, {"$set": {"revoked_at": m.now()}}
    )


async def user_from_token(db: Database, token: str) -> Document | None:
    """The user of a live session; refreshes `last_seen_at` (at most every 5 minutes) and the
    30-day expiry. A banned user raises `403 account_banned`."""
    now = m.now()
    # The session and its user in one round trip: this runs on every request.
    found = await db[SESSIONS].aggregate(
        [
            {
                "$match": {
                    "token_hash": crypto.token_hash(token),
                    "revoked_at": None,
                    "expires_at": {"$gt": now},
                }
            },
            {"$limit": 1},
            {
                "$lookup": {
                    "from": m.USERS,
                    "localField": "user_id",
                    "foreignField": "_id",
                    "as": "users",
                }
            },
        ]
    )
    session = next(iter(await found.to_list(1)), None)
    if session is None:
        return None
    user: Document | None = next(iter(session["users"]), None)
    if user is None or user.get("deleted_at") is not None:
        return None
    if is_banned(user):
        raise ban_error(user)
    if now - session["last_seen_at"] >= TOUCH_INTERVAL:
        await db[SESSIONS].update_one(
            {"_id": session["_id"]},
            {"$set": {"last_seen_at": now, "expires_at": now + SESSION_TTL}},
        )
    return user


async def roles_of(db: Database, user_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = await db[m.USER_ROLES].find({"user_id": user_id}).sort("role", 1).to_list(None)
    return [
        {
            "role": row["role"],
            "scope": None
            if row.get("scope_type") is None
            else {"type": row["scope_type"], "id": str(row["scope_id"])},
        }
        for row in rows
    ]


async def me(db: Database, user: Document) -> dict[str, Any]:
    scheduled = user.get("deletion_scheduled_at")
    return {
        "id": str(user["_id"]),
        "email": user["email"],
        "email_verified": user.get("email_verified_at") is not None,
        "display_name": user["display_name"],
        "locale": user["locale"],
        "avatar": user.get("avatar"),
        "roles": await roles_of(db, user["_id"]),
        "created_at": user["created_at"].isoformat().replace("+00:00", "Z"),
        "deletion_scheduled_at": scheduled.isoformat().replace("+00:00", "Z")
        if scheduled
        else None,
        "totp_enabled": user.get("totp_enabled_at") is not None,
    }
