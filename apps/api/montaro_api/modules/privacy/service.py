"""Privacy zones: CRUD and the filter that hides points inside them.

Zones apply only to what OTHER people can see of a user's shared activities. They are never
applied to the user's own views, and not to live position sharing (started explicitly).
"""

import math
import uuid
from collections.abc import Collection, Sequence

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.privacy.schema import MEMBER_OPT_INS, PRIVACY_ZONES, TRAIL_HEAT_OPT_INS
from montaro_api.modules.privacy.schemas import ZoneCreate

MAX_ZONES = 5
EARTH_RADIUS_M = 6_371_008.8


def distance_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle (haversine) distance in meters between two WGS 84 positions."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((phi2 - phi1) / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


async def list_zones(db: Database, user_id: uuid.UUID) -> list[Document]:
    cursor = db[PRIVACY_ZONES].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)])
    return [z async for z in cursor]


async def create_zone(db: Database, user_id: uuid.UUID, payload: ZoneCreate) -> Document:
    if await db[PRIVACY_ZONES].count_documents({"user_id": user_id}) >= MAX_ZONES:
        raise AppError(
            "privacy_zone_limit",
            422,
            f"At most {MAX_ZONES} privacy zones are allowed.",
            {"max": MAX_ZONES},
        )
    zone: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "label": payload.label,
        "center": {"type": "Point", "coordinates": payload.center},
        "radius_m": payload.radius_m,
        "created_at": m.now(),
    }
    await db[PRIVACY_ZONES].insert_one(zone)
    return zone


async def delete_zone(db: Database, user_id: uuid.UUID, zone_id: uuid.UUID) -> None:
    result = await db[PRIVACY_ZONES].delete_one({"_id": zone_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise AppError("not_found", 404, "Privacy zone not found.")


async def apply_privacy_zones[P: Sequence[float]](
    db: Database, user_id: uuid.UUID, points: Sequence[P]
) -> list[P]:
    """Drops every point (`[lon, lat, ...]`) inside any of the user's zones, border included.

    Use it only for data shown to other people, never for the user's own views.
    """
    zones = [
        (z["center"]["coordinates"][0], z["center"]["coordinates"][1], z["radius_m"])
        async for z in db[PRIVACY_ZONES].find({"user_id": user_id})
    ]
    if not zones:
        return list(points)
    return [
        p
        for p in points
        if not any(distance_m(p[0], p[1], lon, lat) <= radius for lon, lat, radius in zones)
    ]


async def is_trail_heat_enabled(db: Database, user_id: uuid.UUID) -> bool:
    return await db[TRAIL_HEAT_OPT_INS].find_one({"_id": user_id}, {"_id": 1}) is not None


async def set_trail_heat_enabled(db: Database, user_id: uuid.UUID, enabled: bool) -> bool:
    """Consent to count this user's activities, anonymously, in the most walked trails layer.

    Turning it off deletes the document; the published layer is recomputed from scratch by the
    next run of the job, so the user's activities leave it then.
    """
    if enabled:
        await db[TRAIL_HEAT_OPT_INS].update_one(
            {"_id": user_id}, {"$setOnInsert": {"created_at": m.now()}}, upsert=True
        )
    else:
        await db[TRAIL_HEAT_OPT_INS].delete_one({"_id": user_id})
    return enabled


async def is_plan_badge_public(db: Database, user_id: uuid.UUID) -> bool:
    return await db[PLAN_BADGE_OPT_INS].find_one({"_id": user_id}, {"_id": 1}) is not None


async def set_plan_badge_public(db: Database, user_id: uuid.UUID, enabled: bool) -> bool:
    """Whether other people may see the user's plan badge. Off (no document) by default."""
    if enabled:
        await db[PLAN_BADGE_OPT_INS].update_one(
            {"_id": user_id}, {"$setOnInsert": {"created_at": m.now()}}, upsert=True
        )
    else:
        await db[PLAN_BADGE_OPT_INS].delete_one({"_id": user_id})
    return enabled


async def public_badge_user_ids(db: Database, user_ids: Collection[uuid.UUID]) -> set[uuid.UUID]:
    """The users among `user_ids` who agreed to show their plan badge."""
    if not user_ids:
        return set()
    cursor = db[PLAN_BADGE_OPT_INS].find({"_id": {"$in": list(user_ids)}}, {"_id": 1})
    return {d["_id"] async for d in cursor}


async def is_member_public(db: Database, user_id: uuid.UUID) -> bool:
    return await db[MEMBER_OPT_INS].find_one({"_id": user_id}, {"_id": 1}) is not None


async def set_member_public(db: Database, user_id: uuid.UUID, enabled: bool) -> bool:
    """Whether the user may appear in the public "new members" list. Off (no document) by default."""
    if enabled:
        await db[MEMBER_OPT_INS].update_one(
            {"_id": user_id}, {"$setOnInsert": {"created_at": m.now()}}, upsert=True
        )
    else:
        await db[MEMBER_OPT_INS].delete_one({"_id": user_id})
    return enabled


async def new_public_members(db: Database, limit: int = 12) -> list[dict[str, str]]:
    """The newest members: display name and joining month, nothing more. Everyone is visible in
    the community (owner, 16.12.2026), so there is no opt-in here."""
    out: list[dict[str, str]] = []
    cursor = (
        db[m.USERS]
        .find({"deleted_at": None}, {"display_name": 1, "created_at": 1})
        .sort([("created_at", -1), ("_id", 1)])
        .limit(limit * 2)
    )
    async for user in cursor:
        name = (user.get("display_name") or "").strip()
        if not name:
            continue
        out.append({"name": name[:40], "joined_at": user["created_at"].strftime("%Y-%m")})
        if len(out) >= limit:
            break
    return out
