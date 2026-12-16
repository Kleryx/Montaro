"""Create, read, update, delete and list the trip plans of a user.

Statistics come from the geometry: with a geometry sent by the client they are computed here
from its 3D coordinates (`montaro_geo`, DIN 33466 for hiking); without one the plan gets its
geometry and statistics from `routing.service.route`, whose errors are passed on unchanged.
Whatever cannot be known (no elevations, no walking-time model for the profile) stays `null`.
"""

import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from montaro_geo.elevation import (  # type: ignore[import-untyped,unused-ignore]
    ascent_descent,
    min_max,
)

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.plans.schema import PLAN_SHARES, PLANS
from montaro_api.modules.plans.schemas import (
    UNTIMED_ACTIVITIES,
    Plan,
    PlanCreate,
    PlanPage,
    PlanPatch,
    PlanStats,
    PlanSummary,
    PlanWaypoint,
    waypoint_dicts,
)
from montaro_api.modules.routing.schemas import LineStringGeometry, Waypoint
from montaro_api.modules.routing.service import (
    duration_s,
    elevations_of,
    route,
    segment_lengths,
)

MAX_PLANS = 500


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores: the answer then equals what
    a later read gives."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found() -> AppError:
    return AppError("not_found", 404, "Plan not found.")


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )


def _whole(value: float | None) -> int | None:
    return None if value is None else round(value)


def compute_stats(coordinates: list[list[float]], profile: str) -> PlanStats:
    """Statistics of a client-sent geometry. If any position lacks an elevation, every value
    that depends on elevation is unknown: the missing ones are not guessed."""
    length = sum(segment_lengths(coordinates))
    elevations = elevations_of(coordinates)
    if any(e is None for e in elevations):
        ascent = descent = low = high = None
    else:
        ascent, descent = ascent_descent(elevations)
        low, high = min_max(elevations)
    return PlanStats(
        length_m=round(length),
        ascent_m=_whole(ascent),
        descent_m=_whole(descent),
        duration_s=duration_s(profile, length, ascent, descent),
        min_ele_m=_whole(low),
        max_ele_m=_whole(high),
    )


def _timed(stats: PlanStats, activity: str | None) -> PlanStats:
    """Without the duration when the walking-time model does not describe the activity."""
    if activity in UNTIMED_ACTIVITIES:
        return stats.model_copy(update={"duration_s": None})
    return stats


async def _routed(
    db: Database, waypoints: Sequence[Waypoint], profile: Any
) -> tuple[dict[str, Any], PlanStats]:
    result = await route(db, list(waypoints), profile)
    geometry = {"type": "LineString", "coordinates": result.geometry.coordinates}
    return geometry, PlanStats(**result.stats.model_dump())


def share_url(plan_id: uuid.UUID) -> str:
    return f"{get_settings().web_url.rstrip('/')}/plan?plan={plan_id}"


def _summary_fields(doc: Document) -> dict[str, Any]:
    link = doc["visibility"] == "link"
    return {
        "id": doc["_id"],
        "name": doc["name"],
        "description": doc["description"],
        "profile": doc["profile"],
        "activity": doc.get("activity"),
        "stats": PlanStats(**doc["stats"]),
        "visibility": doc["visibility"],
        "share_url": share_url(doc["_id"]) if link else None,
        "created_at": doc["created_at"],
        "updated_at": doc["updated_at"],
    }


def to_summary(doc: Document) -> PlanSummary:
    return PlanSummary(**_summary_fields(doc))


def _positions(waypoints: list[dict[str, Any]]) -> list[tuple[float, float]]:
    return [(w["lon"], w["lat"]) for w in waypoints]


def to_plan(doc: Document, *, personal: bool = True) -> Plan:
    """`personal=False` is for a reader who only has the link: without where the owner sleeps or
    camps, when they are away, their notes and their gear."""
    return Plan(
        **_summary_fields(doc),
        waypoints=[
            PlanWaypoint(**w) if personal else PlanWaypoint(lon=w["lon"], lat=w["lat"])
            for w in doc["waypoints"]
        ],
        geometry=LineStringGeometry(coordinates=doc["geometry"]["coordinates"]),
        trip=doc.get("trip") if personal else None,
        camps=doc.get("camps", []) if personal else [],
    )


async def create(db: Database, user_id: uuid.UUID, payload: PlanCreate) -> Plan:
    if await db[PLANS].count_documents({"user_id": user_id}) >= MAX_PLANS:
        raise AppError(
            "plan_limit_reached",
            422,
            f"You can keep at most {MAX_PLANS} plans.",
            {"limit": MAX_PLANS},
        )
    if payload.geometry is None:
        geometry, stats = await _routed(db, payload.waypoints, payload.profile)
    else:
        geometry = payload.geometry.model_dump()
        stats = compute_stats(payload.geometry.coordinates, payload.profile)
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": payload.name,
        "description": payload.description,
        "profile": payload.profile,
        "waypoints": waypoint_dicts(payload.waypoints),
        "geometry": geometry,
        "stats": _timed(stats, payload.activity).model_dump(),
        "visibility": payload.visibility,
        "activity": payload.activity,
        "trip": payload.trip.model_dump() if payload.trip else None,
        "camps": [c.model_dump() for c in payload.camps],
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[PLANS].insert_one(doc)
    return to_plan(doc)


async def get(db: Database, plan_id: uuid.UUID, user_id: uuid.UUID | None) -> Plan:
    """The owner, or anyone when the plan is shared by link. Otherwise it does not exist."""
    doc = await db[PLANS].find_one({"_id": plan_id})
    if doc is None:
        raise _not_found()
    if doc["user_id"] == user_id:
        return to_plan(doc)
    # A plan shared with this account (#1243) is readable by them.
    shared = (
        user_id is not None
        and await db[PLAN_SHARES].find_one({"plan_id": plan_id, "recipient_id": user_id})
        is not None
    )
    if not shared and doc["visibility"] != "link":
        raise _not_found()
    return to_plan(doc, personal=shared)


async def update(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID, patch: PlanPatch) -> Plan:
    doc = await db[PLANS].find_one({"_id": plan_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    sent = patch.model_fields_set
    changes: dict[str, Any] = {}
    for field in ("name", "description", "visibility", "activity"):
        if field in sent:
            changes[field] = getattr(patch, field)
    if "trip" in sent:
        changes["trip"] = patch.trip.model_dump() if patch.trip else None
    if patch.camps is not None:
        changes["camps"] = [c.model_dump() for c in patch.camps]
    activity = changes["activity"] if "activity" in changes else doc.get("activity")
    profile = patch.profile if "profile" in sent and patch.profile else doc["profile"]
    waypoints = waypoint_dicts(patch.waypoints) if "waypoints" in sent and patch.waypoints else None
    if profile != doc["profile"]:
        changes["profile"] = profile
    if waypoints is not None and waypoints != doc["waypoints"]:
        changes["waypoints"] = waypoints

    if patch.geometry is not None:
        changes["geometry"] = patch.geometry.model_dump()
        stats = compute_stats(patch.geometry.coordinates, profile)
        changes["stats"] = _timed(stats, activity).model_dump()
    elif (
        "geometry" in sent
        or "profile" in changes
        or ("waypoints" in changes and _positions(waypoints or []) != _positions(doc["waypoints"]))
    ):
        # `geometry: null`, or a new profile or moved waypoints without a geometry: the old
        # geometry no longer matches, so a new route is asked from the routing service. A change
        # of the nights alone keeps the route.
        points = [
            Waypoint(**w)
            for w in (changes["waypoints"] if "waypoints" in changes else doc["waypoints"])
        ]
        geometry, stats = await _routed(db, points, profile)
        changes["geometry"] = geometry
        changes["stats"] = _timed(stats, activity).model_dump()
    elif activity != doc.get("activity"):
        # The same route, but the walking time may become known or unknown.
        stats = compute_stats(doc["geometry"]["coordinates"], profile)
        changes["stats"] = _timed(stats, activity).model_dump()

    if changes:
        changes = {**m.touch(changes), "updated_at": _now()}
        await db[PLANS].update_one({"_id": plan_id}, {"$set": changes})
        doc.update(changes)
    return to_plan(doc)


async def delete(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> None:
    result = await db[PLANS].delete_one({"_id": plan_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found()
    await db[PLAN_SHARES].delete_many({"plan_id": plan_id})


def _after(cursor: Cursor) -> Document:
    try:
        created_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid_cursor() from exc
    return {
        "$or": [
            {"created_at": {"$lt": created_at}},
            {"created_at": created_at, "_id": {"$lt": last_id}},
        ]
    }


async def list_plans(db: Database, user_id: uuid.UUID, page: PageParams) -> PlanPage:
    """The user's own plans, newest first."""
    query: Document = {"user_id": user_id}
    if page.cursor:
        query.update(_after(page.cursor))
    rows = [
        r
        async for r in db[PLANS]
        .find(query, {"waypoints": 0, "geometry": 0})
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return PlanPage(items=[to_summary(r) for r in rows], next_cursor=next_cursor)
