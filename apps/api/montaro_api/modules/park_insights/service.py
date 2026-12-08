"""Consent, the weekly aggregation and the reads of the park administrations."""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.park_insights.schema import (
    AGGREGATE_OPT_INS,
    MIN_USERS,
    PARK_INSIGHTS_WEEKLY,
)
from montaro_api.modules.park_insights.schemas import InsightRow

ROW_LIMIT = 20000
# Activities imported from Strava never count (the terms of that source).
EXCLUDED_SOURCES = ["strava"]


# --- consent ---------------------------------------------------------------------------------


async def is_enabled(db: Database, user_id: uuid.UUID) -> bool:
    return await db[AGGREGATE_OPT_INS].find_one({"_id": user_id}, {"_id": 1}) is not None


async def set_enabled(db: Database, user_id: uuid.UUID, enabled: bool) -> bool:
    if enabled:
        await db[AGGREGATE_OPT_INS].update_one(
            {"_id": user_id}, {"$setOnInsert": {"created_at": m.now()}}, upsert=True
        )
    else:
        await db[AGGREGATE_OPT_INS].delete_one({"_id": user_id})
    return enabled


# --- aggregation -----------------------------------------------------------------------------


def week_start_of(moment: datetime) -> datetime:
    """Monday 00:00 UTC of the week that contains `moment`."""
    moment = moment.astimezone(UTC) if moment.tzinfo else moment.replace(tzinfo=UTC)
    monday = moment.date() - timedelta(days=moment.weekday())
    return datetime(monday.year, monday.month, monday.day, tzinfo=UTC)


async def aggregate_week(db: Database, week_start: datetime) -> int:
    """Recomputes one week from scratch; returns the number of rows kept.

    Only activities of users who consented, linked to a trail, and not from Strava count. A
    trail-week below `MIN_USERS` distinct users is never written, so a recompute after somebody
    withdrew consent removes rows that fell under the threshold.
    """
    week_end = week_start + timedelta(days=7)
    opted_in = [d["_id"] async for d in db[AGGREGATE_OPT_INS].find({}, {"_id": 1})]
    per_trail: list[dict[str, Any]] = []
    if opted_in:
        per_trail = [
            doc
            async for doc in await db[ACTIVITIES].aggregate(
                [
                    {
                        "$match": {
                            "user_id": {"$in": opted_in},
                            "trail_id": {"$ne": None},
                            "source": {"$nin": EXCLUDED_SOURCES},
                            "started_at": {"$gte": week_start, "$lt": week_end},
                        }
                    },
                    {"$group": {"_id": {"t": "$trail_id", "u": "$user_id"}, "n": {"$sum": 1}}},
                    {
                        "$group": {
                            "_id": "$_id.t",
                            "users": {"$sum": 1},
                            "visits": {"$sum": "$n"},
                        }
                    },
                    {"$match": {"users": {"$gte": MIN_USERS}}},
                ]
            )
        ]
    rows: list[dict[str, Any]] = []
    if per_trail:
        trail_ids = [d["_id"] for d in per_trail]
        links = [
            link
            async for link in db[m.TRAIL_AREAS].find({"trail_id": {"$in": trail_ids}})
        ]
        parks = {
            d["_id"]
            async for d in db[m.AREAS].find(
                {"_id": {"$in": list({k["area_id"] for k in links})}, "kind": "protected_area"},
                {"_id": 1},
            )
        }
        by_trail: dict[uuid.UUID, list[uuid.UUID]] = {}
        for link in links:
            if link["area_id"] in parks:
                by_trail.setdefault(link["trail_id"], []).append(link["area_id"])
        for doc in per_trail:
            for area_id in by_trail.get(doc["_id"], []):
                rows.append(
                    {
                        "area_id": area_id,
                        "trail_id": doc["_id"],
                        "week_start": week_start,
                        "visits": doc["visits"],
                        "users": doc["users"],
                    }
                )
    await db[PARK_INSIGHTS_WEEKLY].delete_many({"week_start": week_start})
    if rows:
        await db[PARK_INSIGHTS_WEEKLY].insert_many(rows)
    return len(rows)


async def aggregate_recent(db: Database, now: datetime | None = None, weeks: int = 2) -> int:
    """The last `weeks` finished weeks (the older ones catch activities that synced late)."""
    current = week_start_of(now or m.now())
    total = 0
    for back in range(1, weeks + 1):
        total += await aggregate_week(db, current - timedelta(days=7 * back))
    return total


# --- who may read ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Viewer:
    user: CurrentUser
    # None: admin, every area. Otherwise the areas a park admin looks after.
    area_ids: list[uuid.UUID] | None


async def get_viewer(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[Database, Depends(get_db)],
) -> Viewer:
    roles = [doc async for doc in db[m.USER_ROLES].find({"user_id": user.id})]
    if any(r["role"] == "admin" and r.get("scope_type") is None for r in roles):
        return Viewer(user, None)
    areas = [
        r["scope_id"]
        for r in roles
        if r["role"] == "park_admin" and r.get("scope_type") == "area" and r.get("scope_id")
    ]
    if areas:
        return Viewer(user, areas)
    raise AppError("forbidden", 403, "You do not have permission for this action.")


async def list_insights(
    db: Database,
    viewer: Viewer,
    area_id: uuid.UUID | None,
    since: date | None,
    until: date | None,
) -> list[InsightRow]:
    query: dict[str, Any] = {"users": {"$gte": MIN_USERS}}
    if viewer.area_ids is None:
        if area_id is not None:
            query["area_id"] = area_id
    elif area_id is not None:
        if area_id not in viewer.area_ids:
            raise AppError("forbidden", 403, "This area is not yours.")
        query["area_id"] = area_id
    else:
        query["area_id"] = {"$in": viewer.area_ids}
    window: dict[str, datetime] = {}
    if since:
        window["$gte"] = week_start_of(datetime(since.year, since.month, since.day, tzinfo=UTC))
    if until:
        window["$lte"] = datetime(until.year, until.month, until.day, tzinfo=UTC)
    if window:
        query["week_start"] = window
    docs = [
        d
        async for d in db[PARK_INSIGHTS_WEEKLY]
        .find(query)
        .sort([("week_start", 1), ("area_id", 1), ("trail_id", 1)])
        .limit(ROW_LIMIT)
    ]
    area_names = {
        a["_id"]: a.get("name")
        async for a in db[m.AREAS].find({"_id": {"$in": list({d["area_id"] for d in docs})}})
    }
    trail_names = {
        t["_id"]: t.get("name")
        async for t in db[m.TRAILS].find({"_id": {"$in": list({d["trail_id"] for d in docs})}})
    }
    return [
        InsightRow(
            area_id=d["area_id"],
            area_name=area_names.get(d["area_id"]),
            trail_id=d["trail_id"],
            trail_name=trail_names.get(d["trail_id"]),
            week_start=d["week_start"].date(),
            visits=d["visits"],
            users=d["users"],
        )
        for d in docs
    ]
