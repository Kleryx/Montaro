"""Connect, refresh, sync and import: the framework shared by every provider."""

import base64
import hashlib
import json
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError
from redis.asyncio import Redis

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.activities import service as activities_service
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.activities.schemas import ActivityCreate
from montaro_api.modules.integrations import tokens as crypto
from montaro_api.modules.integrations.base import (
    INTEGRATIONS_NAMESPACE,
    PROVIDER_NAMES,
    Connection,
    Provider,
    ProviderUnauthorized,
    ProviderUnavailable,
    Tokens,
)
from montaro_api.modules.integrations.registry import discover
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS, INTEGRATION_IMPORTS
from montaro_api.modules.integrations.schemas import IntegrationItem
from montaro_api.modules.integrations.settings import (
    IntegrationsSettings,
    get_integrations_settings,
)

log = get_logger("montaro.integrations")

STATE_TTL_S = 600
STATE_PREFIX = "integrations:state:"
SYNC_COOLDOWN_S = 600
SYNC_PREFIX = "integrations:sync:"
REFRESH_MARGIN = timedelta(minutes=5)
DEFAULT_NEXT = "/account/connections"
RECONNECT_REQUIRED = "reconnect_required"


def state_invalid() -> AppError:
    return AppError("oauth_state_invalid", 400, "The connection was interrupted or has expired.")


def reconnect_required() -> AppError:
    return AppError(RECONNECT_REQUIRED, 409, "The connection must be authorized again.")


def provider_unavailable() -> AppError:
    return AppError("provider_unavailable", 502, "The provider did not answer.")


def safe_next(value: str | None) -> str:
    """Only a relative path on this site; anything else becomes the connections page."""
    if (
        not value
        or not value.startswith("/")
        or value.startswith(("//", "/\\"))
        or any(ord(c) < 32 or c == "\\" for c in value)
    ):
        return DEFAULT_NEXT
    return value


def result_url(web_url: str, next_path: str, **query: str) -> str:
    separator = "&" if "?" in next_path else "?"
    return f"{web_url.rstrip('/')}{next_path}{separator}{urlencode(query)}"


def callback_url(settings: IntegrationsSettings, request_base: str, provider: str) -> str:
    base = (settings.public_api_url or request_base).rstrip("/")
    return f"{base}/api/v1/integrations/{provider}/callback"


def _aware(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


# --- listing ----------------------------------------------------------------------------------


async def list_integrations(db: Database, user_id: uuid.UUID) -> list[IntegrationItem]:
    available = discover()
    connections = {
        c["provider"]: c async for c in db[INTEGRATION_CONNECTIONS].find({"user_id": user_id})
    }
    items = []
    for name, display in PROVIDER_NAMES.items():
        provider = available.get(name)
        conn = connections.get(name)
        items.append(
            IntegrationItem(
                provider=name,
                name=display,
                enabled=provider is not None and provider.is_configured(),
                connected=conn is not None,
                status=conn["status"] if conn else None,
                last_sync_at=_aware(conn["last_sync_at"]) if conn else None,
                last_error=conn["last_error"] if conn else None,
            )
        )
    return items


# --- connect and callback ---------------------------------------------------------------------


async def start(
    redis: Redis,
    provider: Provider,
    user_id: uuid.UUID,
    request_base: str,
    next_path: str | None,
) -> str:
    """The provider's authorization address; `state` and the PKCE verifier wait in Redis."""
    settings = get_integrations_settings()
    crypto.encrypt(settings, "check")  # no token key: fail now, before the user leaves the site
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64) if provider.supports_pkce else None
    redirect_uri = callback_url(settings, request_base, provider.name)
    record = {
        "provider": provider.name,
        "user_id": str(user_id),
        "verifier": verifier,
        "redirect_uri": redirect_uri,
        "next": safe_next(next_path),
    }
    await redis.set(STATE_PREFIX + state, json.dumps(record), ex=STATE_TTL_S)
    challenge = _challenge(verifier) if verifier else None
    return provider.authorize_url(state, challenge, redirect_uri)


async def take_state(redis: Redis, state: str | None) -> dict[str, Any]:
    """The record of a state, once: it is deleted on the first read."""
    if not state:
        raise state_invalid()
    raw = await redis.getdel(STATE_PREFIX + state)
    if raw is None:
        raise state_invalid()
    record: dict[str, Any] = json.loads(raw)
    return record


async def _guard(provider: Provider, awaited: Any) -> Any:
    """Maps the failures of a provider call: `401` and network errors."""
    try:
        return await awaited
    except ProviderUnauthorized:
        raise
    except (ProviderUnavailable, httpx.HTTPError) as exc:
        log.warning("integration_provider_unavailable", provider=provider.name)
        raise provider_unavailable() from exc


def _store_fields(settings: IntegrationsSettings, tokens: Tokens) -> Document:
    return {
        "access_token_enc": crypto.encrypt(settings, tokens.access_token),
        "refresh_token_enc": (
            crypto.encrypt(settings, tokens.refresh_token) if tokens.refresh_token else None
        ),
        "expires_at": tokens.expires_at,
    }


async def finish_connect(
    db: Database,
    redis: Redis,
    provider: Provider,
    record: dict[str, Any],
    code: str | None,
) -> None:
    """Exchanges the code and keeps the encrypted tokens; one connection per user and provider."""
    if record.get("provider") != provider.name:
        raise state_invalid()
    if not code:
        raise AppError("oauth_denied", 400, "The provider did not authorize the connection.")
    settings = get_integrations_settings()
    try:
        tokens = await _guard(
            provider, provider.exchange_code(code, record.get("verifier"), record["redirect_uri"])
        )
    except ProviderUnauthorized:
        raise AppError(
            "oauth_denied", 400, "The provider did not authorize the connection."
        ) from None
    if not tokens.external_user_id:
        raise provider_unavailable()
    user_id = uuid.UUID(record["user_id"])
    fields = {
        **_store_fields(settings, tokens),
        "external_user_id": tokens.external_user_id,
        "scopes": list(tokens.scopes),
        "status": "active",
        "last_error": None,
    }
    await db[INTEGRATION_CONNECTIONS].update_one(
        {"user_id": user_id, "provider": provider.name},
        {
            "$set": fields,
            "$setOnInsert": {"_id": uuid.uuid4(), "last_sync_at": None, "created_at": _now()},
        },
        upsert=True,
    )


def _now() -> datetime:
    stamp = datetime.now(UTC)
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


# --- tokens -----------------------------------------------------------------------------------


def to_connection(doc: Document) -> Connection:
    settings = get_integrations_settings()
    refresh = doc["refresh_token_enc"]
    return Connection(
        id=doc["_id"],
        user_id=doc["user_id"],
        provider=doc["provider"],
        external_user_id=doc["external_user_id"],
        tokens=Tokens(
            access_token=crypto.decrypt(settings, doc["access_token_enc"]),
            refresh_token=crypto.decrypt(settings, refresh) if refresh else None,
            expires_at=_aware(doc["expires_at"]),
            external_user_id=doc["external_user_id"],
            scopes=tuple(doc["scopes"]),
        ),
    )


async def mark_reconnect_required(db: Database, connection_id: uuid.UUID) -> None:
    await db[INTEGRATION_CONNECTIONS].update_one(
        {"_id": connection_id}, {"$set": {"status": "error", "last_error": RECONNECT_REQUIRED}}
    )


async def fresh_connection(db: Database, provider: Provider, doc: Document) -> Connection:
    """The connection with a valid access token: refreshed when it expires within 5 minutes."""
    conn = to_connection(doc)
    expires_at = conn.tokens.expires_at
    if expires_at is None or expires_at - _now() > REFRESH_MARGIN:
        return conn
    if conn.tokens.refresh_token is None:
        await mark_reconnect_required(db, conn.id)
        raise reconnect_required()
    try:
        new = await _guard(provider, provider.refresh(conn.tokens))
    except ProviderUnauthorized:
        await mark_reconnect_required(db, conn.id)
        raise reconnect_required() from None
    # A refresh may keep the old refresh token (the provider then omits it).
    keep = new.refresh_token or conn.tokens.refresh_token
    stored = Tokens(new.access_token, keep, new.expires_at, conn.tokens.external_user_id)
    await db[INTEGRATION_CONNECTIONS].update_one(
        {"_id": conn.id}, {"$set": _store_fields(get_integrations_settings(), stored)}
    )
    return Connection(conn.id, conn.user_id, conn.provider, conn.external_user_id, stored)


# --- disconnect -------------------------------------------------------------------------------


async def revoke_and_delete(db: Database, provider: Provider | None, doc: Document) -> None:
    """Revokes at the provider (best effort: the user can always disconnect) and drops the
    tokens. The imported activities stay."""
    if provider is not None:
        try:
            await provider.revoke(to_connection(doc).tokens)
        except Exception:  # the provider may be down or the token already invalid
            log.warning("integration_revoke_failed", provider=doc["provider"])
    await db[INTEGRATION_CONNECTIONS].delete_one({"_id": doc["_id"]})


async def disconnect(db: Database, user_id: uuid.UUID, name: str) -> None:
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"user_id": user_id, "provider": name})
    if doc is None:
        raise AppError("not_found", 404, "This integration is not connected.")
    await revoke_and_delete(db, discover().get(name), doc)


# --- sync -------------------------------------------------------------------------------------


async def claim_sync(redis: Redis, user_id: uuid.UUID, name: str) -> None:
    """At most one manual sync per 10 minutes for a user and provider (`429` otherwise)."""
    key = f"{SYNC_PREFIX}{user_id}:{name}"
    if await redis.set(key, "1", ex=SYNC_COOLDOWN_S, nx=True):
        return
    ttl = await redis.ttl(key)
    retry_after = ttl if ttl > 0 else SYNC_COOLDOWN_S
    raise AppError(
        "rate_limited",
        429,
        "This integration was synchronized a moment ago.",
        headers={"Retry-After": str(retry_after)},
    )


async def sync_connection(db: Database, connection_id: uuid.UUID) -> dict[str, int]:
    """Imports the activities that are new at the provider. A failed activity does not stop
    the others; a rejected token marks the connection `error` / `reconnect_required`."""
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"_id": connection_id})
    if doc is None or doc["status"] == "revoked":
        return {"imported": 0, "skipped": 0, "failed": 0}
    provider = discover().get(doc["provider"])
    if provider is None or not provider.is_configured():
        return {"imported": 0, "skipped": 0, "failed": 0}
    started = _now()
    try:
        conn = await fresh_connection(db, provider, doc)
        ids = await _guard(
            provider, provider.list_new_activities(conn, _aware(doc["last_sync_at"]))
        )
    except AppError as exc:
        await _record_error(db, connection_id, exc.code)
        return {"imported": 0, "skipped": 0, "failed": 0}
    except ProviderUnauthorized:
        await mark_reconnect_required(db, connection_id)
        return {"imported": 0, "skipped": 0, "failed": 0}
    counts = {"imported": 0, "skipped": 0, "failed": 0}
    for external_id in ids:
        outcome = await _import_one(db, provider, conn, external_id)
        counts[outcome] += 1
        if outcome == "failed" and await _status(db, connection_id) == "error":
            break
    if await _status(db, connection_id) == "error":
        return counts  # a rejected token already stored `reconnect_required`
    update: Document = {"last_error": "import_failed" if counts["failed"] else None}
    if not counts["failed"]:
        update["last_sync_at"] = started
    await db[INTEGRATION_CONNECTIONS].update_one({"_id": connection_id}, {"$set": update})
    return counts


async def _status(db: Database, connection_id: uuid.UUID) -> str | None:
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"_id": connection_id}, {"status": 1})
    return None if doc is None else str(doc["status"])


async def _record_error(db: Database, connection_id: uuid.UUID, code: str) -> None:
    if code == RECONNECT_REQUIRED:
        return  # already stored by `mark_reconnect_required`
    await db[INTEGRATION_CONNECTIONS].update_one(
        {"_id": connection_id}, {"$set": {"last_error": code}}
    )


async def import_external(
    db: Database, connection_id: uuid.UUID, external_id: str
) -> str | None:
    """Imports one external activity (a webhook event). Returns the outcome or `None` when the
    connection is gone."""
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"_id": connection_id})
    if doc is None or doc["status"] == "revoked":
        return None
    provider = discover().get(doc["provider"])
    if provider is None or not provider.is_configured():
        return None
    try:
        conn = await fresh_connection(db, provider, doc)
    except AppError as exc:
        await _record_error(db, connection_id, exc.code)
        return "failed"
    return await _import_one(db, provider, conn, external_id)


# --- import -----------------------------------------------------------------------------------


def client_id_of(provider: str, external_id: str) -> uuid.UUID:
    return uuid.uuid5(INTEGRATIONS_NAMESPACE, f"{provider}:{external_id}")


async def _import_one(
    db: Database, provider: Provider, conn: Connection, external_id: str
) -> str:
    """`imported`, `skipped` (already imported) or `failed`; the same external id never makes
    two activities."""
    if await db[INTEGRATION_IMPORTS].count_documents(
        {"provider": provider.name, "external_id": external_id}, limit=1
    ):
        return "skipped"
    try:
        payload = await _guard(provider, provider.fetch_activity(conn, external_id))
    except ProviderUnauthorized:
        await mark_reconnect_required(db, conn.id)
        return "failed"
    except AppError:
        return "failed"
    client_id = client_id_of(provider.name, external_id)
    existing = await db[ACTIVITIES].find_one({"user_id": conn.user_id, "client_id": client_id})
    activity_id: uuid.UUID
    outcome = "skipped"
    if existing is not None:
        activity_id = existing["_id"]
    else:
        try:
            create = ActivityCreate(
                client_id=client_id,
                type=payload.type,  # type: ignore[arg-type]
                name=re.sub(r"\s+", " ", payload.name).strip()[:120] or provider.display_name,
                started_at=payload.started_at,
                points=[list(p) for p in payload.points],  # type: ignore[misc]
            )
            activity = await activities_service._store(
                db, conn.user_id, create, "ro", source=provider.name
            )
            activity_id = activity.id
            outcome = "imported"
        except AppError as exc:
            if exc.code != "duplicate_activity":
                log.warning("integration_import_failed", provider=provider.name, code=exc.code)
                return "failed"
            activity_id = uuid.UUID(exc.details["activity_id"])
        except ValidationError:
            log.warning("integration_import_invalid", provider=provider.name)
            return "failed"
    try:
        await db[INTEGRATION_IMPORTS].insert_one(
            {
                "_id": uuid.uuid4(),
                "user_id": conn.user_id,
                "provider": provider.name,
                "external_id": external_id,
                "activity_id": activity_id,
                "imported_at": _now(),
            }
        )
    except DuplicateKeyError:
        return "skipped"
    return outcome
