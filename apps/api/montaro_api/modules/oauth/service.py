"""Sign-in flows: state and PKCE in Redis, code exchange, account linking and creation."""

import base64
import hashlib
import json
import secrets
import uuid
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

from pymongo.errors import DuplicateKeyError
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.auth import service as auth
from montaro_api.modules.auth.schema import EMAIL_TOKENS
from montaro_api.modules.oauth import providers, tokens
from montaro_api.modules.oauth.providers import Identity, Provider
from montaro_api.modules.oauth.schema import OAUTH_IDENTITIES
from montaro_api.modules.oauth.settings import OAuthSettings

STATE_TTL_S = 600
STATE_PREFIX = "oauth:state:"
DISPLAY_NAME_MAX = 50
DISPLAY_NAME_MIN = 2
FALLBACK_NAME = {"ro": "Utilizator", "en": "User"}
APP_LOCALES = ("ro", "en")


def state_invalid() -> AppError:
    return AppError("oauth_state_invalid", 400, "The sign-in was interrupted or has expired.")


def email_missing(reason: str) -> AppError:
    return AppError(
        "oauth_email_missing", 422, "The provider did not give a usable e-mail address.",
        {"reason": reason},
    )  # fmt: skip


def safe_next(value: str | None) -> str:
    """Only a relative path on this site; anything else becomes `/`."""
    if (
        not value
        or not value.startswith("/")
        or value.startswith(("//", "/\\"))
        or any(ord(c) < 32 or c == "\\" for c in value)
    ):
        return "/"
    return value


def login_error_url(web_url: str, code: str) -> str:
    return f"{web_url.rstrip('/')}/login?{urlencode({'error': code})}"


def callback_url(provider: Provider, settings: OAuthSettings, request_base: str) -> str:
    base = (settings.public_api_url or request_base).rstrip("/")
    return f"{base}/api/v1/auth/oauth/{provider.name}/callback"


# --- web flow --------------------------------------------------------------------------------


def _challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


@dataclass(frozen=True)
class Started:
    url: str
    state: str


async def start(
    redis: Redis,
    provider: Provider,
    settings: OAuthSettings,
    request_base: str,
    next_path: str | None,
    terms_version: str | None,
) -> Started:
    """The provider's authorization address; `state`, PKCE verifier and nonce wait in Redis."""
    client_id, _ = providers.web_credentials(provider, settings)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    nonce = secrets.token_urlsafe(24)
    redirect_uri = callback_url(provider, settings, request_base)
    record = {
        "provider": provider.name,
        "verifier": verifier,
        "nonce": nonce,
        "redirect_uri": redirect_uri,
        "next": safe_next(next_path),
        "terms_version": terms_version,
    }
    await redis.set(STATE_PREFIX + state, json.dumps(record), ex=STATE_TTL_S)
    query = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": provider.scope,
        "state": state,
        "nonce": nonce,
        "code_challenge": _challenge(verifier),
        "code_challenge_method": "S256",
    }
    if provider is providers.APPLE:
        query["response_mode"] = "form_post"
    return Started(f"{provider.authorize_url}?{urlencode(query)}", state)


async def _take_state(
    redis: Redis, provider: Provider, state: str | None, bound_state: str | None
) -> dict[str, Any]:
    """The record of a state, once: it is deleted on the first read. The browser that started
    the flow must be the one that finishes it (`bound_state` is its cookie)."""
    if not state or not bound_state or not secrets.compare_digest(state, bound_state):
        raise state_invalid()
    raw = await redis.getdel(STATE_PREFIX + state)
    if raw is None:
        raise state_invalid()
    record: dict[str, Any] = json.loads(raw)
    if record.get("provider") != provider.name:
        raise state_invalid()
    return record


@dataclass(frozen=True)
class Finished:
    user: Document
    next_path: str


async def finish_web(
    db: Database,
    redis: Redis,
    provider: Provider,
    settings: OAuthSettings,
    *,
    code: str | None,
    state: str | None,
    bound_state: str | None,
    provider_error: str | None,
    apple_user: str | None,
) -> Finished:
    record = await _take_state(redis, provider, state, bound_state)
    if provider_error:
        raise state_invalid()  # the person cancelled, or the provider refused the request
    if not code:
        raise providers.token_invalid()
    client_id, client_secret = providers.web_credentials(provider, settings)
    tokens_response = await providers.exchange_code(
        provider,
        {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": record["redirect_uri"],
            "client_id": client_id,
            "client_secret": client_secret,
            "code_verifier": record["verifier"],
        },
    )
    identity = await providers.verify_id_token(
        provider, tokens_response["id_token"], [client_id], nonce=record["nonce"]
    )
    refresh = tokens_response.get("refresh_token")
    # Encrypted before the account is touched: an unusable key must not leave a half sign-in.
    encrypted = (
        tokens.encrypt(settings, refresh)
        if provider is providers.APPLE and isinstance(refresh, str) and refresh
        else None
    )
    name = identity.name or (_apple_name(apple_user) if provider is providers.APPLE else None)
    user = await sign_in(db, provider, identity, name, record.get("terms_version"))
    if encrypted is not None:
        await db[OAUTH_IDENTITIES].update_one(
            {"provider": provider.name, "subject": identity.subject},
            {"$set": {"refresh_token_enc": encrypted}},
        )
    return Finished(user, record["next"])


# --- mobile flow -----------------------------------------------------------------------------


async def finish_mobile(
    db: Database,
    provider: Provider,
    settings: OAuthSettings,
    token: str,
    full_name: str | None,
) -> Document:
    audiences = providers.mobile_audiences(provider, settings)
    identity = await providers.verify_id_token(provider, token, audiences)
    return await sign_in(db, provider, identity, identity.name or _clean(full_name), None)


# --- accounts --------------------------------------------------------------------------------


def _clean(value: str | None) -> str | None:
    return value.strip() if value and value.strip() else None


def _apple_name(raw: str | None) -> str | None:
    """Apple sends the name only on the first sign-in, as a JSON `user` form field."""
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        name = parsed["name"]
        return _clean(f"{name.get('firstName') or ''} {name.get('lastName') or ''}")
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def locale_of(identity: Identity) -> str:
    primary = (identity.locale or "").replace("_", "-").split("-")[0].lower()
    return primary if primary in APP_LOCALES else "ro"


def display_name_for(name: str | None, email: str, locale: str) -> str:
    candidate = (name or "")[:DISPLAY_NAME_MAX].strip()
    if len(candidate) < DISPLAY_NAME_MIN:
        candidate = email.partition("@")[0][:DISPLAY_NAME_MAX].strip()
    if len(candidate) < DISPLAY_NAME_MIN:
        candidate = FALLBACK_NAME[locale]
    return candidate


async def _link(db: Database, user_id: uuid.UUID, provider: Provider, identity: Identity) -> None:
    await db[OAUTH_IDENTITIES].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "provider": provider.name,
            "subject": identity.subject,
            "email": identity.email,
            "created_at": m.now(),
        }
    )


async def _checked(user: Document) -> Document:
    if auth.is_banned(user):
        raise auth.ban_error(user)
    return user


async def _claim_unverified(db: Database, user: Document) -> None:
    """The provider proved the mailbox, so the account is the mailbox owner's. Whoever opened
    the account without proving it (and may have set the password) loses access."""
    await db[m.USERS].update_one(
        {"_id": user["_id"]},
        {"$set": m.touch({"email_verified_at": m.now()}), "$unset": {"password_hash": ""}},
    )
    await db[EMAIL_TOKENS].update_many(
        {"user_id": user["_id"], "used_at": None}, {"$set": {"used_at": m.now()}}
    )
    await auth.revoke_all_sessions(db, user["_id"])


async def sign_in(
    db: Database,
    provider: Provider,
    identity: Identity,
    name: str | None,
    terms_version: str | None,
) -> Document:
    """The user for a verified identity: known, linked by e-mail, or newly created."""
    known = await db[OAUTH_IDENTITIES].find_one(
        {"provider": provider.name, "subject": identity.subject}
    )
    if known is not None:
        user = await db[m.USERS].find_one({"_id": known["user_id"]})
        if user is not None and user.get("deleted_at") is None:
            return await _checked(user)
        await db[OAUTH_IDENTITIES].delete_one({"_id": known["_id"]})

    if not identity.email:
        raise email_missing("missing")
    if not identity.email_verified:
        raise email_missing("unverified")
    email = identity.email

    if not identity.private_relay:
        existing = await db[m.USERS].find_one({"email_lower": email.lower()})
        if existing is not None and existing.get("deleted_at") is None:
            await _checked(existing)
            try:
                await _link(db, existing["_id"], provider, identity)
            except DuplicateKeyError:
                return await sign_in_again(db, provider, identity)
            if existing.get("email_verified_at") is None:
                await _claim_unverified(db, existing)
            return existing

    locale = locale_of(identity)
    fields: dict[str, Any] = {
        "email": email,
        "display_name": display_name_for(name, email, locale),
        "locale": locale,
        "email_verified_at": m.now(),
    }
    if terms_version:
        fields["terms_version"] = terms_version
        fields["terms_accepted_at"] = m.now()
    user = m.new_document(m.USERS, **fields)
    try:
        await db[m.USERS].insert_one(user)
    except DuplicateKeyError:
        # Same address registered a moment ago (or belongs to a deleted account).
        raise email_missing("in_use") from None
    try:
        await _link(db, user["_id"], provider, identity)
    except DuplicateKeyError:
        await db[m.USERS].delete_one({"_id": user["_id"]})
        return await sign_in_again(db, provider, identity)
    return user


async def sign_in_again(db: Database, provider: Provider, identity: Identity) -> Document:
    """Two sign-ins of the same person raced: the winner's identity is the one to use."""
    known = await db[OAUTH_IDENTITIES].find_one(
        {"provider": provider.name, "subject": identity.subject}
    )
    user = await db[m.USERS].find_one({"_id": known["user_id"]}) if known is not None else None
    if user is None:
        raise providers.token_invalid()
    return await _checked(user)
