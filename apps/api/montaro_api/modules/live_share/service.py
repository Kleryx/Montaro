"""Live position sharing.

The person starts a share explicitly, for a limited time, and can stop it at any moment; that
explicit action is what makes the position visible to whoever holds the link. Because of that,
privacy zones are NOT applied to shared positions (they would hide the very place the person
wants to be found). Positions are deleted for good 24 hours after the share ends.
"""

import base64
import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from pymongo import ASCENDING
from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.live_share.schema import LIVE_LINKS, LIVE_POSITIONS, LIVE_SHARES
from montaro_api.modules.live_share.schemas import PositionIn, ShareCreate
from montaro_api.modules.live_share.settings import MIN_KEY_LENGTH, get_live_share_settings

MAX_FUTURE = timedelta(minutes=1)
POSITIONS_INTERVAL_S = 4
TRACK_WINDOW = timedelta(hours=6)
TRACK_MAX_POINTS = 500
KEEP_AFTER_END = timedelta(hours=24)


def new_token() -> str:
    """32 random bytes, base64url without padding."""
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def effective_status(share: Document, now: datetime) -> str:
    """`ended` and `expired` are stored by the job, but are also derived so that a share never
    looks active after its time ran out, even before the hourly job runs."""
    if share["ended_at"] is not None and share["status"] == "active":
        return "ended"
    if share["status"] == "active" and share["expires_at"] <= now:
        return "expired"
    return str(share["status"])


async def create_share(
    db: Database, user_id: uuid.UUID, payload: ShareCreate
) -> tuple[Document, str]:
    token = new_token()
    now = m.now()
    share: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "token_hash": token_hash(token),
        "label": payload.label.strip(),
        "plan_id": payload.plan_id,
        "created_at": now,
        "expires_at": now + timedelta(minutes=payload.duration_minutes),
        "ended_at": None,
        "status": "active",
    }
    await db[LIVE_SHARES].insert_one(share)
    return share, token


def share_url(token: str) -> str:
    return f"{get_settings().web_url.rstrip('/')}/live/{token}"


# The fixed link (#1289) -----------------------------------------------------------------------


def _link_key() -> bytes | None:
    key = get_live_share_settings().link_key
    return key.encode() if key and len(key) >= MIN_KEY_LENGTH else None


def link_configured() -> bool:
    return _link_key() is not None


def _derive_code(key: bytes, user_id: uuid.UUID, nonce: bytes) -> str:
    """The code of the link: HMAC of the user and a random nonce with the server key. The database
    holds the nonce and the hash of the code, never the code: without the key it cannot be read."""
    digest = hmac.new(key, user_id.bytes + nonce, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


async def fixed_link(db: Database, user_id: uuid.UUID, *, regenerate: bool = False) -> str:
    """The person's tracking code, created the first time. `regenerate`: a new code; the old one
    stops working at once (404, like a link that never existed)."""
    key = _link_key()
    if key is None:
        raise AppError(
            "provider_not_configured", 503, "The fixed tracking link is not configured."
        )
    link = None if regenerate else await db[LIVE_LINKS].find_one({"_id": user_id})
    if link is None:
        nonce = secrets.token_bytes(16)
        code = _derive_code(key, user_id, nonce)
        await db[LIVE_LINKS].replace_one(
            {"_id": user_id},
            {"_id": user_id, "nonce": nonce, "code_hash": token_hash(code), "created_at": m.now()},
            upsert=True,
        )
        return code
    code = _derive_code(key, user_id, bytes(link["nonce"]))
    if bytes(link["code_hash"]) != token_hash(code):
        # The server key changed: the old code is gone anyway; the hash follows the new one.
        await db[LIVE_LINKS].update_one({"_id": user_id}, {"$set": {"code_hash": token_hash(code)}})
    return code


async def _current_share(db: Database, user_id: uuid.UUID, now: datetime) -> Document | None:
    """The newest share of the person that is on right now, if any."""
    query = {"user_id": user_id, "status": "active", "ended_at": None, "expires_at": {"$gt": now}}
    return await db[LIVE_SHARES].find_one(query, sort=[("created_at", -1)])


async def own_share(db: Database, user_id: uuid.UUID, share_id: uuid.UUID) -> Document:
    share = await db[LIVE_SHARES].find_one({"_id": share_id, "user_id": user_id})
    if share is None:
        raise AppError("not_found", 404, "Share not found.")
    return share


async def list_active(db: Database, user_id: uuid.UUID) -> list[Document]:
    now = m.now()
    query = {"user_id": user_id, "status": "active", "ended_at": None, "expires_at": {"$gt": now}}
    return [s async for s in db[LIVE_SHARES].find(query).sort("created_at", -1)]


async def stop_share(db: Database, user_id: uuid.UUID, share_id: uuid.UUID) -> Document:
    share = await own_share(db, user_id, share_id)
    if effective_status(share, m.now()) != "active":
        return share
    now = m.now()
    await db[LIVE_SHARES].update_one(
        {"_id": share_id, "status": "active"}, {"$set": {"status": "ended", "ended_at": now}}
    )
    return {**share, "status": "ended", "ended_at": now}


def _check_times(positions: list[PositionIn], now: datetime) -> list[datetime]:
    times = []
    for position in positions:
        recorded = position.recorded_at
        recorded = recorded if recorded.tzinfo else recorded.replace(tzinfo=UTC)
        if recorded > now + MAX_FUTURE:
            raise AppError(
                "invalid_recorded_at", 422, "recorded_at cannot be more than 1 minute ahead."
            )
        times.append(recorded)
    return times


async def add_positions(
    db: Database, redis: Redis, user_id: uuid.UUID, share_id: uuid.UUID, positions: list[PositionIn]
) -> None:
    share = await own_share(db, user_id, share_id)
    now = m.now()
    if effective_status(share, now) != "active":
        raise AppError("share_ended", 410, "This share has ended.")
    times = _check_times(positions, now)
    try:
        # One request per 4 s per share; the key expires on its own.
        accepted = await redis.set(f"live_share:{share_id}", "1", nx=True, ex=POSITIONS_INTERVAL_S)
    except RedisError as exc:
        raise AppError("provider_unavailable", 503, "Rate limiter unavailable.") from exc
    if not accepted:
        raise AppError(
            "rate_limited",
            429,
            "Send positions at most once every 4 seconds.",
            headers={"Retry-After": str(POSITIONS_INTERVAL_S)},
        )
    await db[LIVE_POSITIONS].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "share_id": share_id,
                "recorded_at": recorded,
                "geom": {"type": "Point", "coordinates": [p.lon, p.lat]},
                "accuracy_m": p.accuracy_m,
                "battery_pct": p.battery_pct,
            }
            for p, recorded in zip(positions, times, strict=True)
        ]
    )


def simplify(points: list[list[float]], limit: int = TRACK_MAX_POINTS) -> list[list[float]]:
    """At most `limit` points, evenly spaced, always keeping the first and the last."""
    if len(points) <= limit:
        return points
    step = (len(points) - 1) / (limit - 1)
    return [points[round(i * step)] for i in range(limit)]


NOT_SHARING: dict[str, Any] = {
    "label": "",
    "status": "not_sharing",
    "expires_at": None,
    "last_position": None,
    "track": None,
    "plan": None,
}


async def public_view(db: Database, token: str) -> dict[str, Any]:
    """The page behind a link. A fixed link (#1289) shows the share that is on right now, and
    nothing at all while none is; a per-share link (before #1289) shows its own share."""
    now = m.now()
    hashed = token_hash(token)
    link = await db[LIVE_LINKS].find_one({"code_hash": hashed}, {"_id": 1})
    if link is not None:
        current = await _current_share(db, link["_id"], now)
        return dict(NOT_SHARING) if current is None else await _share_view(db, current, now)
    share = await db[LIVE_SHARES].find_one({"token_hash": hashed})
    if share is None:
        raise AppError("not_found", 404, "Share not found.")
    return await _share_view(db, share, now)


async def _share_view(db: Database, share: Document, now: datetime) -> dict[str, Any]:
    """Positions are those sent in this share only."""
    status = effective_status(share, now)
    since = now - TRACK_WINDOW
    rows = [
        p
        async for p in db[LIVE_POSITIONS]
        .find({"share_id": share["_id"], "recorded_at": {"$gte": since}})
        .sort("recorded_at", ASCENDING)
    ]
    last = None
    if rows:
        row = rows[-1]
        lon, lat = row["geom"]["coordinates"]
        last = {
            "lon": lon,
            "lat": lat,
            "accuracy_m": row["accuracy_m"],
            "recorded_at": row["recorded_at"],
            "battery_pct": row["battery_pct"],
        }
    coordinates = simplify([list(r["geom"]["coordinates"]) for r in rows])
    track = {"type": "LineString", "coordinates": coordinates} if len(coordinates) >= 2 else None
    return {
        "label": share["label"],
        "status": status,
        "expires_at": share["expires_at"],
        "last_position": last,
        "track": track,
        # Trip plans arrive with their own module; until then no plan is shown.
        "plan": None,
    }


async def cleanup(db: Database, now: datetime | None = None) -> dict[str, int]:
    """Marks timed-out shares as expired and deletes positions of shares that ended > 24 h ago."""
    now = now or m.now()
    expired = await db[LIVE_SHARES].update_many(
        {"status": "active", "ended_at": None, "expires_at": {"$lte": now}},
        [{"$set": {"status": "expired", "ended_at": "$expires_at"}}],
    )
    old = [
        s["_id"]
        async for s in db[LIVE_SHARES].find(
            {"ended_at": {"$ne": None, "$lte": now - KEEP_AFTER_END}}, {"_id": 1}
        )
    ]
    deleted = 0
    if old:
        result = await db[LIVE_POSITIONS].delete_many({"share_id": {"$in": old}})
        deleted = result.deleted_count
    return {"expired": expired.modified_count, "positions_deleted": deleted}
