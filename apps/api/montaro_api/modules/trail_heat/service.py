"""Builds and reads the most walked trails layer (#717).

Privacy rules, all enforced here:
- only activities of users who turned the setting on (`modules/privacy`, off by default);
- Strava activities never count (`exclude_from_aggregates`, source `strava`);
- the first and last 500 m of every activity and everything inside the owner's privacy zones
  are dropped before anything is counted (`geometry.usable_runs`);
- a segment is published only when at least `MIN_USERS` distinct people walked it;
- the result holds the segment and a level: no user, activity, time or exact count.
The layer is rebuilt from scratch, so opting out or deleting an activity removes it at the next run.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np
from shapely.geometry.base import BaseGeometry

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.activities.processing import unpack_points
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.activity_matching.match import projection_of
from montaro_api.modules.privacy.schema import PRIVACY_ZONES, TRAIL_HEAT_OPT_INS
from montaro_api.modules.trail_heat import geometry as geo
from montaro_api.modules.trail_heat.schema import TRAIL_HEAT_SEGMENTS
from montaro_api.modules.trail_heat.schemas import HeatSegment, TrailHeatOut

# A segment appears only when walked by at least this many different people.
MIN_USERS = 10
# Levels by distinct people: [10, 25) low, [25, 100) medium, 100 or more high.
MEDIUM_FROM = 25
HIGH_FROM = 100
# Activities of the last year count.
WINDOW_DAYS = 365
# On foot or on snow: not bicycles, via ferrata or "other".
ACTIVITY_TYPES = ["hiking", "running", "snowshoe", "ski_touring"]
EXCLUDED_SOURCES = ["strava"]
ROW_LIMIT = 20000


def level_of(users: int) -> str | None:
    if users < MIN_USERS:
        return None
    if users >= HIGH_FROM:
        return "high"
    return "medium" if users >= MEDIUM_FROM else "low"


async def _track(db: Database, activity_id: uuid.UUID) -> tuple[Any, Any] | None:
    raw = await db[ACTIVITY_TRACKS].find_one({"activity_id": activity_id}, {"points": 1})
    if raw and raw.get("points"):
        points = unpack_points(raw["points"])
        return (
            np.array([p[0] for p in points], dtype=np.float64),
            np.array([p[1] for p in points], dtype=np.float64),
        )
    doc = await db[ACTIVITIES].find_one({"_id": activity_id}, {"geometry": 1})
    coords = ((doc or {}).get("geometry") or {}).get("coordinates") or []
    if len(coords) < 2:
        return None
    return (
        np.array([c[0] for c in coords], dtype=np.float64),
        np.array([c[1] for c in coords], dtype=np.float64),
    )


async def rebuild_layer(db: Database, now: datetime | None = None) -> dict[str, int]:
    """Recomputes the whole layer; returns how many segments were published."""
    moment = now or m.now()
    run_id = moment
    opted_in = [d["_id"] async for d in db[TRAIL_HEAT_OPT_INS].find({}, {"_id": 1})]
    published: list[Document] = []
    if opted_in:
        zones: dict[uuid.UUID, list[tuple[float, float, float]]] = {}
        async for z in db[PRIVACY_ZONES].find({"user_id": {"$in": opted_in}}):
            zones.setdefault(z["user_id"], []).append(
                (z["center"]["coordinates"][0], z["center"]["coordinates"][1], z["radius_m"])
            )
        by_trail: dict[uuid.UUID, list[tuple[uuid.UUID, uuid.UUID]]] = {}
        async for a in db[ACTIVITIES].find(
            {
                "user_id": {"$in": opted_in},
                "trail_id": {"$ne": None},
                "type": {"$in": ACTIVITY_TYPES},
                "source": {"$nin": EXCLUDED_SOURCES},
                "exclude_from_aggregates": {"$ne": True},
                "started_at": {"$gte": moment - timedelta(days=WINDOW_DAYS)},
            },
            {"user_id": 1, "trail_id": 1},
        ):
            by_trail.setdefault(a["trail_id"], []).append((a["_id"], a["user_id"]))
        for trail_id, walks in by_trail.items():
            # Fewer people on the whole trail than the threshold: no segment can reach it.
            if len({user for _, user in walks}) < MIN_USERS:
                continue
            trail = await db[m.TRAILS].find_one({"_id": trail_id, "status": "active"}, {"geom": 1})
            if not trail or not trail.get("geom"):
                continue
            published += await _trail_rows(db, trail_id, trail["geom"], walks, zones, moment)
    if published:
        await db[TRAIL_HEAT_SEGMENTS].insert_many(published)
    await db[TRAIL_HEAT_SEGMENTS].delete_many({"computed_at": {"$ne": run_id}})
    return {"segments": len(published), "opted_in": len(opted_in)}


async def _trail_rows(
    db: Database,
    trail_id: uuid.UUID,
    trail_geom: dict[str, Any],
    walks: list[tuple[uuid.UUID, uuid.UUID]],
    zones: dict[uuid.UUID, list[tuple[float, float, float]]],
    computed_at: datetime,
) -> list[Document]:
    flat = _flat_coords(trail_geom)
    if len(flat) < 2:
        return []
    proj = projection_of(
        np.array([c[0] for c in flat], dtype=np.float64),
        np.array([c[1] for c in flat], dtype=np.float64),
    )
    segments = geo.trail_segments(proj, trail_geom)
    if not segments:
        return []
    walkers: list[set[uuid.UUID]] = [set() for _ in segments]
    for activity_id, user_id in walks:
        track = await _track(db, activity_id)
        if track is None:
            continue
        area: BaseGeometry | None = geo.usable_runs(proj, track[0], track[1], zones.get(user_id, []))
        if area is None:
            continue
        for index, segment in enumerate(segments):
            if user_id not in walkers[index] and geo.passes_along(area, segment):
                walkers[index].add(user_id)
    rows: list[Document] = []
    for segment, people in zip(segments, walkers, strict=True):
        level = level_of(len(people))
        if level is None:
            continue
        rows.append(
            {
                "_id": uuid.uuid4(),
                "trail_id": trail_id,
                "level": level,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [geo.to_lonlat(proj, x, y) for x, y in segment.coords],
                },
                "computed_at": computed_at,
            }
        )
    return rows


def _flat_coords(geometry: dict[str, Any]) -> list[list[float]]:
    raw = geometry.get("coordinates") or []
    if geometry.get("type") == "LineString":
        return list(raw)
    return [c for part in raw for c in part]


async def read_layer(db: Database, bbox: tuple[float, float, float, float] | None) -> TrailHeatOut:
    query: Document = {}
    if bbox:
        w, s, e, n = bbox
        query["geometry"] = {
            "$geoIntersects": {
                "$geometry": {
                    "type": "Polygon",
                    "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]],
                }
            }
        }
    docs = [d async for d in db[TRAIL_HEAT_SEGMENTS].find(query).limit(ROW_LIMIT)]
    latest = await db[TRAIL_HEAT_SEGMENTS].find_one({}, {"computed_at": 1}, sort=[("computed_at", -1)])
    return TrailHeatOut(
        min_users=MIN_USERS,
        computed_at=latest["computed_at"].replace(tzinfo=UTC) if latest else None,
        items=[HeatSegment(level=d["level"], geometry=d["geometry"]) for d in docs],
    )
