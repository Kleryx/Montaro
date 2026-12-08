"""Recognizes the trail followed in each activity (#171).

The job takes activities with no `activity_matches` row, loads the owner's own track (raw points,
or the stored geometry when they are missing) and the active trails whose geometry crosses the
track's box, and keeps the one with the highest coverage among those that match (see `match.py`).
Only the activity's own data is read: never other users' activities.

`activities.trail_id` is set directly with an update (the SQL `UPDATE ... WHERE trail_id IS NULL`
becomes a filtered `update_one`) and only while it is still `null`, so a link chosen by the user,
before or while the job runs, is never overwritten.
"""

import math
from datetime import UTC, datetime

import numpy as np
from numpy.typing import NDArray

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.activities.processing import unpack_points
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.activity_matching import match
from montaro_api.modules.activity_matching.schema import ACTIVITY_MATCHES

BATCH = 100
MAX_CANDIDATES = 200
_PAD_M = match.DISTANCE_M + 20


def _now() -> datetime:
    return datetime.now(UTC)


async def _track(db: Database, activity: Document) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    raw = await db[ACTIVITY_TRACKS].find_one({"activity_id": activity["_id"]}, {"points": 1})
    if raw and raw.get("points"):
        points = unpack_points(raw["points"])
        return (
            np.array([p[0] for p in points], dtype=np.float64),
            np.array([p[1] for p in points], dtype=np.float64),
        )
    coords = (activity.get("geometry") or {}).get("coordinates") or []
    return (
        np.array([c[0] for c in coords], dtype=np.float64),
        np.array([c[1] for c in coords], dtype=np.float64),
    )


def _box(lon: NDArray[np.float64], lat: NDArray[np.float64]) -> list[list[float]]:
    """The track's box grown by a little more than the matching distance, as a GeoJSON ring."""
    pad_lat = _PAD_M / 111_320.0
    pad_lon = _PAD_M / (111_320.0 * max(math.cos(math.radians(float(lat.mean()))), 0.1))
    w, e = float(lon.min()) - pad_lon, float(lon.max()) + pad_lon
    s, n = float(lat.min()) - pad_lat, float(lat.max()) + pad_lat
    return [[w, s], [e, s], [e, n], [w, n], [w, s]]


async def best_trail(db: Database, activity: Document) -> tuple[Document | None, match.Score | None]:
    """The matching trail with the highest coverage (and that score), or `(None, best score seen)`."""
    lon, lat = await _track(db, activity)
    if len(lon) < 2:
        return None, None
    proj = match.projection_of(lon, lat)
    track = match.track_line(proj, lon, lat)
    if track is None:
        return None, None
    query = {
        "status": "active",
        "geom": {"$geoIntersects": {"$geometry": {"type": "Polygon", "coordinates": [_box(lon, lat)]}}},
    }
    chosen: tuple[Document, match.Score] | None = None
    seen: match.Score | None = None
    async for trail in db[m.TRAILS].find(query, {"geom": 1}).limit(MAX_CANDIDATES):
        line = match.trail_line(proj, trail["geom"])
        if line is None:
            continue
        found = match.score(track, line)
        if seen is None or found.coverage > seen.coverage:
            seen = found
        if found.matches and (chosen is None or found.coverage > chosen[1].coverage):
            chosen = (trail, found)
    return (chosen[0], chosen[1]) if chosen else (None, seen)


async def match_activity(db: Database, activity: Document) -> Document | None:
    """Records the match of one activity (the trail, or none) and links it when it has no trail."""
    trail, found = await best_trail(db, activity)
    trail_id = trail["_id"] if trail else None
    await db[ACTIVITY_MATCHES].replace_one(
        {"_id": activity["_id"]},
        {
            "user_id": activity["user_id"],
            "trail_id": trail_id,
            "coverage": round(found.coverage, 4) if found else 0.0,
            "track_share": round(found.track_share, 4) if found else 0.0,
            "computed_at": _now(),
        },
        upsert=True,
    )
    if trail_id is not None:
        await db[ACTIVITIES].update_one(
            {"_id": activity["_id"], "trail_id": None}, {"$set": m.touch({"trail_id": trail_id})}
        )
    return trail


async def match_new_activities(db: Database, limit: int = BATCH) -> dict[str, int]:
    """The periodic job: activities without a row, then the rows of deleted activities."""
    pipeline: list[Document] = [
        {"$lookup": {"from": ACTIVITY_MATCHES, "localField": "_id", "foreignField": "_id", "as": "row"}},
        {"$match": {"row": {"$size": 0}}},
        {"$sort": {"created_at": 1}},
        {"$limit": limit},
        {"$project": {"user_id": 1, "geometry": 1}},
    ]
    activities = await (await db[ACTIVITIES].aggregate(pipeline)).to_list(limit)
    matched = 0
    for activity in activities:
        if await match_activity(db, activity) is not None:
            matched += 1

    orphans_pipeline: list[Document] = [
        {"$lookup": {"from": ACTIVITIES, "localField": "_id", "foreignField": "_id", "as": "a"}},
        {"$match": {"a": {"$size": 0}}},
        {"$limit": 500},
        {"$project": {"_id": 1}},
    ]
    orphans = [d["_id"] for d in await (await db[ACTIVITY_MATCHES].aggregate(orphans_pipeline)).to_list(500)]
    if orphans:
        await db[ACTIVITY_MATCHES].delete_many({"_id": {"$in": orphans}})
    return {"processed": len(activities), "matched": matched, "orphans": len(orphans)}
