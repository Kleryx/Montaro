"""Peaks reached in one's own activities.

The job scans activities that have no `activity_peak_scans` entry yet: the named, active `peak`
POIs within 50 m of the raw track (or of the stored geometry when the raw points are missing),
with the time of the nearest point. Reads only ever look at the requesting user's activities.
"""

import uuid
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

import numpy as np

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.activities.processing import unpack_points
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.activity_peaks.detect import RADIUS_M, bbox, nearest
from montaro_api.modules.activity_peaks.schema import ACTIVITY_PEAK_SCANS, ACTIVITY_PEAKS
from montaro_api.modules.activity_peaks.schemas import (
    ActivityPeak,
    ActivityPeaks,
    PeakPoi,
    PointGeometry,
    ReachedPeak,
    ReachedPeaks,
)

BATCH = 100
ZONE = ZoneInfo("Europe/Bucharest")
MAX_CANDIDATES = 2000


def _now() -> datetime:
    return datetime.now(UTC)


async def _track(db: Database, activity: Document) -> tuple[np.ndarray, np.ndarray, list[int] | None]:
    raw = await db[ACTIVITY_TRACKS].find_one({"activity_id": activity["_id"]}, {"points": 1})
    if raw and raw.get("points"):
        points = unpack_points(raw["points"])
        lon = np.array([p[0] for p in points], dtype=np.float64)
        lat = np.array([p[1] for p in points], dtype=np.float64)
        return lon, lat, [p[3] for p in points]
    coords = activity["geometry"]["coordinates"]
    lon = np.array([c[0] for c in coords], dtype=np.float64)
    lat = np.array([c[1] for c in coords], dtype=np.float64)
    return lon, lat, None


def _time_at(activity: Document, times: list[int] | None, index: int) -> datetime:
    if times is not None and 0 <= index < len(times) and times[index] > 0:
        return datetime.fromtimestamp(times[index] / 1000, UTC)
    started: datetime = activity["started_at"]
    return started if started.tzinfo else started.replace(tzinfo=UTC)


async def scan_activity(db: Database, activity: Document) -> int:
    """Records the peaks of one activity (again, if it was scanned before) and marks it scanned."""
    lon, lat, times = await _track(db, activity)
    found: list[dict[str, Any]] = []
    if len(lon) >= 1:
        query = {
            "category": "peak",
            "status": "active",
            "name": {"$type": "string", "$ne": ""},
            "geom": {"$geoWithin": {"$geometry": {"type": "Polygon", "coordinates": [bbox(lon, lat)]}}},
        }
        async for poi in db[m.POIS].find(query, {"geom": 1}).limit(MAX_CANDIDATES):
            plon, plat = poi["geom"]["coordinates"][:2]
            hit = nearest(lon, lat, (plon, plat))
            if hit.distance_m <= RADIUS_M:
                found.append(
                    {
                        "_id": uuid.uuid4(),
                        "activity_id": activity["_id"],
                        "user_id": activity["user_id"],
                        "poi_id": poi["_id"],
                        "reached_at": _time_at(activity, times, hit.index),
                        "distance_m": round(hit.distance_m, 1),
                    }
                )
    await db[ACTIVITY_PEAKS].delete_many({"activity_id": activity["_id"]})
    if found:
        await db[ACTIVITY_PEAKS].insert_many(found)
    await db[ACTIVITY_PEAK_SCANS].replace_one(
        {"_id": activity["_id"]},
        {"user_id": activity["user_id"], "scanned_at": _now(), "peaks": len(found)},
        upsert=True,
    )
    return len(found)


async def scan_new_activities(db: Database, limit: int = BATCH) -> dict[str, int]:
    """The periodic job: activities not scanned yet, then the peaks of deleted activities."""
    pipeline: list[Document] = [
        {"$lookup": {"from": ACTIVITY_PEAK_SCANS, "localField": "_id", "foreignField": "_id", "as": "scan"}},
        {"$match": {"scan": {"$size": 0}}},
        {"$sort": {"created_at": 1}},
        {"$limit": limit},
        {"$project": {"user_id": 1, "started_at": 1, "geometry": 1}},
    ]
    activities = await (await db[ACTIVITIES].aggregate(pipeline)).to_list(limit)
    peaks = 0
    for activity in activities:
        peaks += await scan_activity(db, activity)

    orphans_pipeline: list[Document] = [
        {"$lookup": {"from": ACTIVITIES, "localField": "_id", "foreignField": "_id", "as": "a"}},
        {"$match": {"a": {"$size": 0}}},
        {"$limit": 500},
        {"$project": {"_id": 1}},
    ]
    orphans = [d["_id"] for d in await (await db[ACTIVITY_PEAK_SCANS].aggregate(orphans_pipeline)).to_list(500)]
    if orphans:
        await db[ACTIVITY_PEAKS].delete_many({"activity_id": {"$in": orphans}})
        await db[ACTIVITY_PEAK_SCANS].delete_many({"_id": {"$in": orphans}})
    return {"scanned": len(activities), "peaks": peaks, "orphans": len(orphans)}


def _poi(doc: Document) -> PeakPoi:
    lon, lat = doc["geom"]["coordinates"][:2]
    return PeakPoi(
        id=doc["_id"],
        name=doc.get("name") or "",
        ele_m=doc.get("ele_m"),
        geometry=PointGeometry(coordinates=(lon, lat)),
    )


async def _pois(db: Database, ids: list[uuid.UUID]) -> dict[uuid.UUID, Document]:
    cursor = db[m.POIS].find({"_id": {"$in": ids}}, {"name": 1, "ele_m": 1, "geom": 1})
    return {doc["_id"]: doc async for doc in cursor}


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def aggregate(rows: list[Document]) -> dict[uuid.UUID, tuple[datetime, datetime, int]]:
    """Per peak: first and last time reached and in how many activities."""
    result: dict[uuid.UUID, tuple[datetime, datetime, int]] = {}
    for row in rows:
        at = _utc(row["reached_at"])
        first, last, count = result.get(row["poi_id"], (at, at, 0))
        result[row["poi_id"]] = (min(first, at), max(last, at), count + 1)
    return result


async def my_peaks(db: Database, user_id: uuid.UUID, year: int | None) -> ReachedPeaks:
    query: dict[str, Any] = {"user_id": user_id}
    if year is not None:
        query["reached_at"] = {
            "$gte": datetime(year, 1, 1, tzinfo=ZONE).astimezone(UTC),
            "$lt": datetime(year + 1, 1, 1, tzinfo=ZONE).astimezone(UTC),
        }
    rows = await db[ACTIVITY_PEAKS].find(query, {"poi_id": 1, "reached_at": 1, "activity_id": 1}).to_list(None)
    if rows:
        ids = list({r["activity_id"] for r in rows})
        alive = {
            d["_id"]
            async for d in db[ACTIVITIES].find({"_id": {"$in": ids}, "user_id": user_id}, {"_id": 1})
        }
        rows = [r for r in rows if r["activity_id"] in alive]
    stats = aggregate(rows)
    pois = await _pois(db, list(stats))
    items = [
        ReachedPeak(poi=_poi(pois[pid]), first_reached_at=first, last_reached_at=last, count=count)
        for pid, (first, last, count) in stats.items()
        if pid in pois
    ]
    items.sort(key=lambda i: (-(i.poi.ele_m if i.poi.ele_m is not None else -1e9), i.poi.name))
    return ReachedPeaks(items=items)


async def activity_peaks(db: Database, user_id: uuid.UUID, activity_id: uuid.UUID) -> ActivityPeaks:
    if await db[ACTIVITIES].find_one({"_id": activity_id, "user_id": user_id}, {"_id": 1}) is None:
        raise AppError("not_found", 404, "Activity not found.")
    rows = await db[ACTIVITY_PEAKS].find({"activity_id": activity_id}).sort("reached_at", 1).to_list(None)
    pois = await _pois(db, [r["poi_id"] for r in rows])
    return ActivityPeaks(
        items=[
            ActivityPeak(poi=_poi(pois[r["poi_id"]]), reached_at=_utc(r["reached_at"]))
            for r in rows
            if r["poi_id"] in pois
        ]
    )
