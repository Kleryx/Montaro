"""Create, read, update, delete and list recorded activities.

An activity is private to its owner (`visibility = "private"` unless the user chooses otherwise).
Other users see only `link` and `public` activities; for everything else the answer is `404`, as
if it did not exist. What others see passes through the owner's privacy zones: points inside a
zone are removed from the geometry and from the profile, and the notes are not shown.
"""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.activities import importers, processing
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.activities.schemas import (
    Activity,
    ActivityCreate,
    ActivityPatch,
    ActivitySummary,
    LineStringGeometry,
    Profile,
    Split,
    TrailRef,
)
from montaro_api.modules.activities.settings import get_activities_settings
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.privacy.service import apply_privacy_zones
from montaro_api.modules.trails.service import display_name

log = get_logger("montaro.activities")

DUPLICATE_START_S = 60
DUPLICATE_DISTANCE = 0.02


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found() -> AppError:
    return AppError("not_found", 404, "Activity not found.")


def _invalid_reference(field: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": "not_found"}]},
    )


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )


# --- answers ----------------------------------------------------------------------------------


def to_summary(doc: Document) -> ActivitySummary:
    return ActivitySummary(
        id=doc["_id"],
        name=doc["name"],
        type=doc["type"],
        started_at=doc["started_at"],
        distance_m=doc["distance_m"],
        moving_time_s=doc["moving_time_s"],
        elapsed_time_s=doc["elapsed_time_s"],
        ascent_m=doc.get("ascent_m"),
        descent_m=doc.get("descent_m"),
        max_ele_m=doc.get("max_ele_m"),
        visibility=doc["visibility"],
        source=doc["source"],
    )


async def _shared_view(
    db: Database, doc: Document
) -> tuple[list[list[float]], list[float], list[float | None]]:
    """Geometry and profile without the points inside the owner's privacy zones."""
    geometry = await apply_privacy_zones(db, doc["user_id"], doc["geometry"]["coordinates"])
    profile = doc["profile"]
    indexed = [[p[0], p[1], i] for i, p in enumerate(profile["positions"])]
    kept = [int(p[2]) for p in await apply_privacy_zones(db, doc["user_id"], indexed)]
    return (
        geometry,
        [profile["distances_m"][i] for i in kept],
        [profile["elevations_m"][i] for i in kept],
    )


async def to_activity(db: Database, doc: Document, *, owner: bool, locale: str) -> Activity:
    if owner:
        coordinates = doc["geometry"]["coordinates"]
        distances = doc["profile"]["distances_m"]
        elevations = doc["profile"]["elevations_m"]
    else:
        coordinates, distances, elevations = await _shared_view(db, doc)
    trail = None
    if doc.get("trail_id"):
        found = await db[m.TRAILS].find_one({"_id": doc["trail_id"]})
        if found is not None and found.get("status") != "hidden":
            trail = TrailRef(slug=found["slug"], name=display_name(found, locale))
    return Activity(
        **to_summary(doc).model_dump(),
        geometry=LineStringGeometry(coordinates=coordinates),
        profile=Profile(distances_m=distances, elevations_m=elevations),
        splits=[Split(**s) for s in doc["splits"]],
        trail=trail,
        elevation_source=doc["elevation_source"],
        notes=doc.get("notes") if owner else None,
    )


# --- operations -------------------------------------------------------------------------------


async def _check_references(db: Database, user_id: uuid.UUID, payload: ActivityCreate) -> None:
    """The plan must be the user's; the trail must exist and not be hidden."""
    if payload.plan_id and not await db[PLANS].count_documents(
        {"_id": payload.plan_id, "user_id": user_id}, limit=1
    ):
        raise _invalid_reference("plan_id")
    if payload.trail_id and not await db[m.TRAILS].count_documents(
        {"_id": payload.trail_id, "status": {"$ne": "hidden"}}, limit=1
    ):
        raise _invalid_reference("trail_id")


def _dem_path() -> str | None:
    return get_activities_settings().dem_path


async def create(
    db: Database, user_id: uuid.UUID, payload: ActivityCreate, locale: str
) -> tuple[Activity, bool]:
    """Returns the activity and whether it was created now. The same `client_id` of the same
    user returns the existing activity, unchanged."""
    existing = await db[ACTIVITIES].find_one({"user_id": user_id, "client_id": payload.client_id})
    if existing is not None:
        return await to_activity(db, existing, owner=True, locale=locale), False
    await _check_references(db, user_id, payload)
    return await _store(db, user_id, payload, locale, source="recorded"), True


async def _duplicate_of(
    db: Database, user_id: uuid.UUID, started_at: datetime, distance_m: float
) -> uuid.UUID | None:
    """An activity of the user that starts within 60 s and has the distance within 2%."""
    window = timedelta(seconds=DUPLICATE_START_S)
    async for other in db[ACTIVITIES].find(
        {"user_id": user_id, "started_at": {"$gte": started_at - window, "$lte": started_at + window}}
    ):
        if abs(other["distance_m"] - distance_m) <= DUPLICATE_DISTANCE * other["distance_m"]:
            found: uuid.UUID = other["_id"]
            return found
    return None


async def _store(
    db: Database,
    user_id: uuid.UUID,
    payload: ActivityCreate,
    locale: str,
    *,
    source: str,
) -> Activity:
    points: list[processing.RawPoint] = [tuple(p) for p in payload.points]  # type: ignore[misc]
    if len(points) < 2:
        raise processing.too_few_points()
    result = await asyncio.to_thread(processing.process, points, payload.type, _dem_path())
    if source != "recorded":
        duplicate = await _duplicate_of(db, user_id, payload.started_at, result.distance_m)
        if duplicate is not None:
            raise AppError(
                "duplicate_activity",
                409,
                "This activity was already imported.",
                {"activity_id": str(duplicate)},
            )
    if result.elevation_source == "gps" and _dem_path():
        log.info("activity_elevation_from_gps", reason="dem_missing_or_unreadable")
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "client_id": payload.client_id,
        "type": payload.type,
        "name": payload.name,
        "started_at": payload.started_at,
        "finished_at": payload.started_at + timedelta(seconds=result.elapsed_time_s),
        "distance_m": result.distance_m,
        "moving_time_s": result.moving_time_s,
        "elapsed_time_s": result.elapsed_time_s,
        "ascent_m": result.ascent_m,
        "descent_m": result.descent_m,
        "min_ele_m": result.min_ele_m,
        "max_ele_m": result.max_ele_m,
        # Strava's agreement: its activities stay private and out of aggregate statistics.
        "visibility": "private" if source == "strava" else payload.visibility.value,
        "source": source,
        **({"exclude_from_aggregates": True} if source == "strava" else {}),
        "notes": None,
        "trail_id": payload.trail_id,
        "plan_id": payload.plan_id,
        "geometry": result.geometry,
        "profile": result.profile,
        "splits": result.splits,
        "elevation_source": result.elevation_source,
        "created_at": stamp,
        "updated_at": stamp,
    }
    doc["started_at"] = doc["started_at"].astimezone(UTC)
    try:
        await db[ACTIVITIES].insert_one(doc)
    except DuplicateKeyError:  # a parallel request with the same client_id won
        winner = await db[ACTIVITIES].find_one({"user_id": user_id, "client_id": payload.client_id})
        if winner is None:
            raise
        return await to_activity(db, winner, owner=True, locale=locale)
    try:
        await db[ACTIVITY_TRACKS].insert_one(
            {
                "_id": uuid.uuid4(),
                "activity_id": doc["_id"],
                "points": processing.pack_points(points),
            }
        )
    except Exception:
        await db[ACTIVITIES].delete_one({"_id": doc["_id"]})  # no activity without its track
        raise
    return await to_activity(db, doc, owner=True, locale=locale)


async def import_file(
    db: Database, user_id: uuid.UUID, filename: str | None, data: bytes, locale: str
) -> Activity:
    """Imports a GPX, FIT or TCX file as a private activity (`409` for a duplicate)."""
    imported = await asyncio.to_thread(importers.parse_file, filename, data)
    started_at = datetime.fromtimestamp(imported.points[0][3] / 1000, UTC)
    name = imported.name or f"Activitate importată {started_at.date().isoformat()}"
    payload = ActivityCreate(
        client_id=uuid.uuid4(),
        type=imported.type,
        name=name,
        started_at=started_at,
        points=[list(p) for p in imported.points],  # type: ignore[misc]
    )
    return await _store(db, user_id, payload, locale, source=imported.source)


async def get(db: Database, viewer_id: uuid.UUID, activity_id: uuid.UUID, locale: str) -> Activity:
    doc = await db[ACTIVITIES].find_one({"_id": activity_id})
    if doc is None:
        raise _not_found()
    owner = doc["user_id"] == viewer_id
    if not owner and doc["visibility"] == "private":
        raise _not_found()
    return await to_activity(db, doc, owner=owner, locale=locale)


async def update(
    db: Database, user_id: uuid.UUID, activity_id: uuid.UUID, patch: ActivityPatch, locale: str
) -> Activity:
    doc = await db[ACTIVITIES].find_one({"_id": activity_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    changes: dict[str, Any] = {}
    sent = patch.model_fields_set
    if "name" in sent:
        changes["name"] = patch.name
    if "visibility" in sent and patch.visibility is not None:
        if doc.get("source") == "strava" and patch.visibility.value != "private":
            raise AppError(
                "strava_private_only",
                422,
                "Activities imported from Strava can only be private (Strava API Agreement).",
            )
        changes["visibility"] = patch.visibility.value
    if "notes" in sent:
        changes["notes"] = patch.notes
    if "type" in sent and patch.type is not None:
        changes["type"] = patch.type
        fast = {"bicycle", "mtb"}
        if (patch.type in fast) != (doc["type"] in fast):
            # The speed limit of the moving time depends on the type: recompute from the track.
            track = await db[ACTIVITY_TRACKS].find_one({"activity_id": activity_id})
            if track is not None:
                points = processing.unpack_points(track["points"])
                changes["moving_time_s"] = round(
                    processing.moving_time_of_points(points, patch.type)
                )
    if changes:
        changes = {**m.touch(changes), "updated_at": _now()}
        await db[ACTIVITIES].update_one({"_id": activity_id}, {"$set": changes})
        doc.update(changes)
    return await to_activity(db, doc, owner=True, locale=locale)


async def delete(db: Database, user_id: uuid.UUID, activity_id: uuid.UUID) -> None:
    result = await db[ACTIVITIES].delete_one({"_id": activity_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found()
    await db[ACTIVITY_TRACKS].delete_one({"activity_id": activity_id})


def _after(cursor: Cursor) -> Document:
    try:
        started_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid_cursor() from exc
    return {
        "$or": [
            {"started_at": {"$lt": started_at}},
            {"started_at": started_at, "_id": {"$lt": last_id}},
        ]
    }


async def list_activities(
    db: Database,
    user_id: uuid.UUID,
    page: PageParams,
    year: int | None,
    activity_type: str | None,
) -> tuple[list[ActivitySummary], str | None]:
    """The user's own activities, most recent first."""
    query: Document = {"user_id": user_id}
    if year is not None:
        query["started_at"] = {
            "$gte": datetime(year, 1, 1, tzinfo=UTC),
            "$lt": datetime(year + 1, 1, 1, tzinfo=UTC),
        }
    if activity_type is not None:
        query["type"] = activity_type
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows = [
        r
        async for r in db[ACTIVITIES]
        .find(query)
        .sort([("started_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["started_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return [to_summary(r) for r in rows], next_cursor
