"""Personal records, computed on read from the requesting user's own activities.

An activity counts when it is linked to a trail (`activities.trail_id`, set by #171), has the same
`type` as the one looked at and a positive moving time. Every query filters by `user_id`, so the
activities of other users cannot influence a result or be returned. Nothing is stored: no new
collection, hence no `schema.py` or `delete.py`. Ties share the better rank.
"""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.personal_records.schemas import (
    ActivityRecords,
    MyRecords,
    TrailRecord,
    TrailRef,
)
from montaro_api.modules.trails.service import display_name

_PROJECTION = {"moving_time_s": 1, "started_at": 1, "type": 1, "trail_id": 1}


def _seconds(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or value <= 0:
        return None
    return round(value)


async def _trail_ref(db: Database, trail_id: uuid.UUID) -> TrailRef | None:
    trail = await db[m.TRAILS].find_one({"_id": trail_id})
    if trail is None or not trail.get("slug"):
        return None
    return TrailRef(slug=trail["slug"], name=display_name(trail, "ro"))


async def activity_records(db: Database, user_id: uuid.UUID, activity_id: uuid.UUID) -> ActivityRecords:
    activity = await db[ACTIVITIES].find_one({"_id": activity_id, "user_id": user_id}, _PROJECTION)
    if activity is None:
        raise AppError("not_found", 404, "Activity not found.")
    none = ActivityRecords(
        trail=None,
        this_moving_time_s=None,
        best_moving_time_s=None,
        rank_among_own=None,
        total_on_trail=0,
        previous_best_s=None,
    )
    this_time = _seconds(activity.get("moving_time_s"))
    trail_id = activity.get("trail_id")
    if trail_id is None or this_time is None:
        return none
    trail = await _trail_ref(db, trail_id)
    if trail is None:
        return none
    rows = await (
        db[ACTIVITIES]
        .find({"user_id": user_id, "trail_id": trail_id, "type": activity["type"]}, _PROJECTION)
        .to_list(None)
    )
    times = [(r["_id"], r.get("started_at"), _seconds(r.get("moving_time_s"))) for r in rows]
    times = [t for t in times if t[2] is not None]
    started: datetime | None = activity.get("started_at")
    earlier = [
        t[2]
        for t in times
        if t[0] != activity_id and started is not None and t[1] is not None and _before(t[1], started)
    ]
    return ActivityRecords(
        trail=trail,
        this_moving_time_s=this_time,
        best_moving_time_s=min(t[2] for t in times),
        rank_among_own=1 + sum(1 for t in times if t[2] < this_time),
        total_on_trail=len(times),
        previous_best_s=min(earlier) if earlier else None,
    )


def _before(a: datetime, b: datetime) -> bool:
    if a.tzinfo is None and b.tzinfo is not None:
        a = a.replace(tzinfo=b.tzinfo)
    elif b.tzinfo is None and a.tzinfo is not None:
        b = b.replace(tzinfo=a.tzinfo)
    return a < b


async def my_records(db: Database, user_id: uuid.UUID) -> MyRecords:
    """The best moving time on each trail (and activity type) the user has repeated or done once."""
    rows = await (
        db[ACTIVITIES]
        .find({"user_id": user_id, "trail_id": {"$ne": None}}, _PROJECTION)
        .to_list(None)
    )
    best: dict[tuple[uuid.UUID, str], tuple[int, Document]] = {}
    count: dict[tuple[uuid.UUID, str], int] = {}
    for row in rows:
        seconds = _seconds(row.get("moving_time_s"))
        if seconds is None:
            continue
        key = (row["trail_id"], row["type"])
        count[key] = count.get(key, 0) + 1
        if key not in best or seconds < best[key][0]:
            best[key] = (seconds, row)
    trails = {
        t["_id"]: t
        async for t in db[m.TRAILS].find({"_id": {"$in": list({k[0] for k in best})}})
    }
    items = [
        TrailRecord(
            trail=TrailRef(slug=trails[key[0]]["slug"], name=display_name(trails[key[0]], "ro")),
            type=key[1],
            activity_id=row["_id"],
            best_moving_time_s=seconds,
            total_on_trail=count[key],
        )
        for key, (seconds, row) in best.items()
        if key[0] in trails and trails[key[0]].get("slug")
    ]
    items.sort(key=lambda i: (i.trail.name, i.type))
    return MyRecords(items=items)
