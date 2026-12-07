"""Computes the ways off a trail down to a place, a hut or a road, from real GraphHopper routes.

Samples every 1 km and at the highest point; for each, up to 3 nearest destinations (straight line,
under 8 km). An exit is kept only if its walking time (DIN 33466, from `route(...)`) is shorter than
both continuing to the end and going back to the start (same formula on the trail profile). Each
destination is kept once, at its first sample. At most 60 routing calls per trail. Everything is
labelled "computed, unverified": nothing here says an exit is safe or recommended.
"""

import hashlib
import json
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from montaro_geo.elevation import (  # type: ignore[import-untyped,unused-ignore]
    ascent_descent,
    geodesic_distance_m,
)
from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.routing.schemas import RouteResponse, Waypoint
from montaro_api.modules.routing.service import route
from montaro_api.modules.trail_exits.schema import TRAIL_EXITS
from montaro_api.modules.trail_profile.service import ProfileData, interpolate, load_profile_data

SAMPLE_STEP_M = 1000
MAX_DESTINATIONS = 3
MAX_STRAIGHT_M = 8000
MAX_ROUTE_CALLS = 60
RETRY_DELAY_S = 3600
STALE_AFTER = timedelta(hours=1)
POI_CATEGORIES = ("place", "alpine_hut", "parking")
EXIT_CATEGORY = {"place": "place", "alpine_hut": "alpine_hut", "parking": "road"}
PROVIDER_CODES = {"routing_unavailable", "provider_not_configured", "provider_unavailable"}

RouteFn = Callable[[Waypoint, Waypoint], Awaitable[RouteResponse]]
FindFn = Callable[[float, float], Awaitable[list[Document]]]


class RoutingFailedError(Exception):
    """The routing provider is not configured or does not answer; the job is retried later."""

    def __init__(self, error: AppError) -> None:
        super().__init__(error.message)
        self.code = error.code
        self.status = error.status


def geometry_hash(geom: dict[str, Any]) -> str:
    return hashlib.sha256(
        json.dumps(geom, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


@dataclass
class TrailLine:
    """The trail's parts joined in order, with the cumulative geodesic distance of each point."""

    coords: list[tuple[float, float]]
    distances: list[float]

    @property
    def total(self) -> float:
        return self.distances[-1]

    def point_at(self, distance_m: float) -> tuple[float, float]:
        d = min(max(distance_m, 0.0), self.total)
        for i in range(1, len(self.distances)):
            if d <= self.distances[i]:
                span = self.distances[i] - self.distances[i - 1]
                t = 0.0 if span == 0 else (d - self.distances[i - 1]) / span
                a, b = self.coords[i - 1], self.coords[i]
                return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        return self.coords[-1]


def trail_line(geom: dict[str, Any]) -> TrailLine:
    coords = [(float(c[0]), float(c[1])) for part in geom["coordinates"] for c in part]
    distances = [0.0]
    for a, b in zip(coords, coords[1:], strict=False):
        distances.append(distances[-1] + geodesic_distance_m(a, b))
    return TrailLine(coords, distances)


def sample_distances(line: TrailLine, profile: ProfileData) -> list[float]:
    """Every 1 km (not the start, not the end) plus the highest known point, in trail order."""
    marks = [float(d) for d in range(SAMPLE_STEP_M, int(line.total), SAMPLE_STEP_M)]
    known = [
        (e, d)
        for d, e in zip(profile.distances_m, profile.elevations_m, strict=True)
        if e is not None
    ]
    if known and profile.distances_m[-1] > 0:
        top = max(known, key=lambda pair: (pair[0], -pair[1]))[1]
        scaled = top * line.total / profile.distances_m[-1]
        if 0 < scaled < line.total and all(abs(scaled - d) > 1 for d in marks):
            marks.append(scaled)
    return sorted(marks)


def walking_time_s(
    line: TrailLine, profile: ProfileData, start_m: float, end_m: float, back: bool
) -> int | None:
    """DIN 33466 time along the trail between two distances (`back` walks it end to start)."""
    if end_m <= start_m or profile.distances_m[-1] <= 0:
        return None
    scale = profile.distances_m[-1] / line.total
    lo, hi = start_m * scale, end_m * scale
    inner = [
        e for d, e in zip(profile.distances_m, profile.elevations_m, strict=True) if lo < d < hi
    ]
    values = [interpolate(profile, lo), *inner, interpolate(profile, hi)]
    if back:
        values.reverse()
    ascent, descent = ascent_descent(values)
    return din33466_duration_s(end_m - start_m, ascent, descent)  # type: ignore[no-any-return]


async def compute_exits(
    line: TrailLine, profile: ProfileData, find: FindFn, route_fn: RouteFn
) -> list[dict[str, Any]]:
    """The kept exits, in trail order. Provider errors raise `RoutingFailedError`."""
    items: list[dict[str, Any]] = []
    kept: set[Any] = set()
    calls = 0
    for at in sample_distances(line, profile):
        onward = walking_time_s(line, profile, at, line.total, back=False)
        backward = walking_time_s(line, profile, 0.0, at, back=True)
        if onward is None or backward is None:
            continue
        lon, lat = line.point_at(at)
        for poi in await find(lon, lat):
            if poi["_id"] in kept:
                continue
            if calls >= MAX_ROUTE_CALLS:
                return items
            calls += 1
            target = poi["geom"]["coordinates"]
            try:
                result = await route_fn(
                    Waypoint(lon=lon, lat=lat), Waypoint(lon=target[0], lat=target[1])
                )
            except AppError as exc:
                if exc.code in PROVIDER_CODES or exc.status >= 500:
                    raise RoutingFailedError(exc) from exc
                continue  # no route / not snappable: this destination is not an exit
            time_s = result.stats.duration_s
            if time_s is None or time_s >= onward or time_s >= backward:
                continue
            kept.add(poi["_id"])
            items.append(
                {
                    "at_distance_m": round(at),
                    "to": {"name": poi.get("name"), "category": EXIT_CATEGORY[poi["category"]]},
                    "length_m": result.stats.length_m,
                    "duration_s": time_s,
                    "ascent_m": result.stats.ascent_m,
                    "geometry": {"type": "LineString", "coordinates": result.geometry.coordinates},
                }
            )
    return items


def destination_finder(db: Database) -> FindFn:
    async def find(lon: float, lat: float) -> list[Document]:
        query = {
            "status": "active",
            "category": {"$in": list(POI_CATEGORIES)},
            "geom": {
                "$near": {
                    "$geometry": {"type": "Point", "coordinates": [lon, lat]},
                    "$maxDistance": MAX_STRAIGHT_M,
                }
            },
        }
        return (
            await db[m.POIS]
            .find(query, {"name": 1, "category": 1, "geom": 1})
            .limit(MAX_DESTINATIONS)
            .to_list(None)
        )

    return find


def hiking_router(db: Database) -> RouteFn:
    async def go(start: Waypoint, end: Waypoint) -> RouteResponse:
        return await route(db, [start, end], "hiking")

    return go


async def compute_and_store(
    db: Database, trail_id: uuid.UUID, route_fn: RouteFn | None = None
) -> str:
    """The job body. Stores the result for the geometry it started from; on a provider failure
    stores the error (shown by the endpoint) and raises `RoutingFailedError` for the retry."""
    trail = await db[m.TRAILS].find_one({"_id": trail_id})
    if trail is None or trail.get("status") != "active":
        return "skipped"
    digest = geometry_hash(trail["geom"])
    try:
        profile = await load_profile_data(db, trail)
    except AppError as exc:  # no profile yet: nothing is stored, the next request tries again
        return exc.code
    try:
        items = await compute_exits(
            trail_line(trail["geom"]),
            profile,
            destination_finder(db),
            route_fn or hiking_router(db),
        )
    except RoutingFailedError as exc:
        await store(db, trail_id, digest, None, {"code": exc.code, "status": exc.status})
        raise
    await store(db, trail_id, digest, {"items": items}, None)
    return f"ok:{len(items)}"


async def store(
    db: Database,
    trail_id: uuid.UUID,
    digest: str,
    data: dict[str, Any] | None,
    error: dict[str, Any] | None,
) -> None:
    now = m.now()
    await db[TRAIL_EXITS].replace_one(
        {"_id": trail_id},
        {
            "_id": trail_id,
            "trail_id": trail_id,
            "geometry_hash": digest,
            "requested_at": now,
            "computed_at": now if data is not None else None,
            "data": data,
            "error": error,
        },
        upsert=True,
    )


def is_pending_stale(doc: Document, now: datetime) -> bool:
    requested = doc.get("requested_at")
    return requested is None or now - requested > STALE_AFTER
