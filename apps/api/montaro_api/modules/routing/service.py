"""Routes on real trails: statistics, surfaces, SAC scale and the marked trails used.

`route(...)` is the function other modules reuse (plans, emergency exits). Elevation totals come
from `montaro_geo.elevation`, the walking time from DIN 33466 (`montaro_geo.hiking`). Values the
provider does not give stay `None`/"unknown"; nothing is estimated.
"""

from typing import Any, cast

from montaro_geo.elevation import ascent_descent, min_max  # type: ignore[import-untyped,unused-ignore]
from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]
from pyproj import Geod, Transformer
from shapely.geometry import LineString, box, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.routing.client import request_route
from montaro_api.modules.routing.schemas import (
    Leg,
    LineStringGeometry,
    Profile,
    RouteMarking,
    RouteResponse,
    RouteStats,
    SacShare,
    SnappedWaypoint,
    SurfaceShare,
    SurfaceType,
    TrailUsed,
    Waypoint,
)
from montaro_api.modules.routing.settings import RoutingSettings, get_routing_settings

try:  # the running estimate is optional: it does not exist in `montaro_geo` yet
    from montaro_geo.running import running_duration_s  # type: ignore[import-not-found,import-untyped,unused-ignore]
except ImportError:  # pragma: no cover - depends on the installed montaro_geo
    running_duration_s = None

MIN_WAYPOINTS = 2
MAX_WAYPOINTS = 50
MAX_SNAP_M = 500
MAX_ROUTE_M = 300_000
TRAIL_BUFFER_M = 10
MIN_TRAIL_OVERLAP_M = 200
ATTRIBUTION = ["© OpenStreetMap contributors", "GraphHopper"]

PAVED = {"asphalt", "concrete", "paved", "paving_stones", "sett"}
UNPAVED = {"gravel", "fine_gravel", "compacted", "unpaved", "dirt", "ground", "grass"}
PATHS = {"PATH", "FOOTWAY", "TRACK"}
SURFACE_ORDER = ("paved", "unpaved", "path", "unknown")
SAC_VALUES = {1: "T1", 2: "T2", 3: "T3", 4: "T4", 5: "T5", 6: "T6"}
SAC_ORDER = ("T1", "T2", "T3", "T4", "T5", "T6", "unknown")

_GEOD = Geod(ellps="WGS84")
_to_metric = Transformer.from_crs(4326, 3844, always_xy=True).transform  # Stereo 70, metres


def classify_surface(surface: Any, road_class: Any) -> str:
    """paved / unpaved / path / unknown, from the OSM surface and GraphHopper's road class."""
    name = None if surface in (None, "missing", "") else str(surface).lower()
    if name is None:
        return "path" if str(road_class or "").upper() in PATHS else "unknown"
    if name in PAVED:
        return "paved"
    if name in UNPAVED:
        return "unpaved"
    return "unknown"


def sac_of(rating: Any) -> str:
    """`hike_rating` 1-6 gives T1-T6; 0, missing or anything else is unknown."""
    return SAC_VALUES.get(rating, "unknown") if isinstance(rating, int) else "unknown"


def segment_lengths(coords: list[list[float]]) -> list[float]:
    """Geodesic length of each segment (WGS84), in metres."""
    if len(coords) < 2:
        return []
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    return [float(v) for v in _GEOD.line_lengths(lons, lats)]


def per_segment(details: Any, count: int) -> list[Any]:
    """Expands GraphHopper's `[[from, to, value], ...]` into one value per segment."""
    values: list[Any] = [None] * count
    for item in details or []:
        start, end, value = item[0], item[1], item[2]
        for i in range(max(start, 0), min(end, count)):
            values[i] = value
    return values


def elevations_of(coords: list[list[float]]) -> list[float | None]:
    return [c[2] if len(c) > 2 and c[2] is not None else None for c in coords]


def _whole(value: float | None) -> int | None:
    return None if value is None else round(value)


def waypoint_indices(coords: list[list[float]], points: list[Waypoint]) -> list[int]:
    """Where each waypoint sits on the route: first and last are the ends; in between, the
    nearest vertex at or after the previous one."""
    last = len(coords) - 1
    indices = [0]
    for point in points[1:-1]:
        best, best_d = indices[-1], float("inf")
        for i in range(indices[-1], last + 1):
            d = (coords[i][0] - point.lon) ** 2 + (coords[i][1] - point.lat) ** 2
            if d < best_d:
                best, best_d = i, d
        indices.append(best)
    indices.append(last)
    return indices


def duration_s(
    profile: str, length_m: float, ascent: float | None, descent: float | None
) -> int | None:
    if profile == "hiking":
        return din33466_duration_s(length_m, ascent, descent)
    if profile == "running" and running_duration_s is not None:
        return running_duration_s(length_m, ascent, descent)  # type: ignore[no-any-return]
    return None


def tally(keys: list[str], lengths: list[float], order: tuple[str, ...]) -> list[tuple[str, int]]:
    totals: dict[str, float] = {}
    for key, length in zip(keys, lengths, strict=True):
        totals[key] = totals.get(key, 0.0) + length
    return [(key, round(totals[key])) for key in order if totals.get(key, 0) > 0]


def snapped(points: list[Waypoint], raw: Any) -> list[SnappedWaypoint]:
    """Snapped waypoints with their distance; `422 waypoint_not_snappable` beyond 500 m."""
    coords = (raw or {}).get("coordinates") or []
    if len(coords) != len(points):
        raise AppError("routing_unavailable", 503, "The routing provider sent an invalid answer.")
    result = []
    for index, (point, snap) in enumerate(zip(points, coords, strict=True)):
        _, _, distance = _GEOD.inv(point.lon, point.lat, snap[0], snap[1])
        if distance > MAX_SNAP_M:
            raise AppError(
                "waypoint_not_snappable",
                422,
                "A waypoint is too far from any trail or road.",
                {"index": index},
            )
        result.append(SnappedWaypoint(lon=snap[0], lat=snap[1], snap_distance_m=round(distance)))
    return result


def overlapping_trails(coords: list[list[float]], trails: list[Document]) -> list[TrailUsed]:
    """Trails that share at least 200 m with the route (10 m buffer), with the shared length."""
    if len(coords) < 2:
        return []
    route = transform(_to_metric, LineString([(c[0], c[1]) for c in coords]))
    zone = route.buffer(TRAIL_BUFFER_M)
    used: list[tuple[float, TrailUsed]] = []
    for trail in trails:
        geometry = transform(_to_metric, shape(trail["geom"]))
        shared = geometry.intersection(zone).length
        if shared < MIN_TRAIL_OVERLAP_M:
            continue
        marking = trail.get("marking") or {}
        used.append(
            (
                shared,
                TrailUsed(
                    slug=trail["slug"],
                    name=trail.get("name"),
                    marking=RouteMarking(
                        shape=marking.get("shape") or "unknown",
                        color=marking.get("color") or "unknown",
                    ),
                    length_m=round(shared),
                ),
            )
        )
    used.sort(key=lambda pair: (-pair[0], pair[1].slug))
    return [trail for _, trail in used]


async def load_candidate_trails(db: Database, coords: list[list[float]]) -> list[Document]:
    """Active trails meeting the route's bounding box (the exact test is done with Shapely)."""
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    margin = 0.001  # ~100 m: the 10 m buffer must never fall outside the search box
    area = box(min(lons) - margin, min(lats) - margin, max(lons) + margin, max(lats) + margin)
    query = {
        "status": "active",
        "geom": {
            "$geoIntersects": {
                "$geometry": {"type": "Polygon", "coordinates": [list(area.exterior.coords)]}
            }
        },
    }
    fields = {"slug": 1, "name": 1, "marking": 1, "geom": 1}
    return await db[m.TRAILS].find(query, fields).to_list(None)


async def route(
    db: Database,
    waypoints: list[Waypoint],
    profile: Profile = "hiking",
    *,
    prefer_marked: bool = True,
    avoid_roads: bool = True,
    settings: RoutingSettings | None = None,
) -> RouteResponse:
    """A route through all the waypoints, or an `AppError` (see the endpoint for the codes)."""
    if len(waypoints) < MIN_WAYPOINTS:
        raise AppError("validation_error", 422, "At least two waypoints are needed.")
    if len(waypoints) > MAX_WAYPOINTS:
        raise AppError(
            "too_many_waypoints",
            422,
            f"At most {MAX_WAYPOINTS} waypoints are allowed.",
            {"max": MAX_WAYPOINTS, "count": len(waypoints)},
        )
    path = await request_route(
        settings or get_routing_settings(),
        profile,
        [(w.lon, w.lat) for w in waypoints],
        prefer_marked,
        avoid_roads,
    )
    if float(path.get("distance") or 0) > MAX_ROUTE_M:
        raise AppError("route_too_long", 422, "The route is longer than 300 km.")
    coords: list[list[float]] = (path.get("points") or {}).get("coordinates") or []
    if len(coords) < 2:
        raise AppError("no_route", 422, "No route was found between the waypoints.")
    snaps = snapped(waypoints, path.get("snapped_waypoints"))

    lengths = segment_lengths(coords)
    elevations = elevations_of(coords)
    length_m = sum(lengths)
    ascent, descent = ascent_descent(elevations)
    low, high = min_max(elevations)

    provider_time = path.get("time")
    if profile in ("mtb", "bicycle") and provider_time is not None:
        total_duration: int | None = round(provider_time / 1000)
    else:
        total_duration = duration_s(profile, length_m, ascent, descent)

    details = path.get("details") or {}
    count = len(lengths)
    surfaces_raw = per_segment(details.get("surface"), count)
    roads = per_segment(details.get("road_class"), count)
    ratings = per_segment(details.get("hike_rating"), count)
    surface_keys = [classify_surface(s, r) for s, r in zip(surfaces_raw, roads, strict=True)]
    sac_keys = [sac_of(r) for r in ratings]

    legs = []
    cuts = waypoint_indices(coords, waypoints)
    for start, end in zip(cuts, cuts[1:], strict=False):
        leg_length = sum(lengths[start:end])
        leg_asc, leg_desc = ascent_descent(elevations[start : end + 1])
        legs.append(
            Leg(
                length_m=round(leg_length),
                duration_s=duration_s(profile, leg_length, leg_asc, leg_desc),
            )
        )

    trails = await load_candidate_trails(db, coords)
    return RouteResponse(
        geometry=LineStringGeometry(coordinates=coords),
        waypoints_snapped=snaps,
        stats=RouteStats(
            length_m=round(length_m),
            ascent_m=_whole(ascent),
            descent_m=_whole(descent),
            duration_s=total_duration,
            min_ele_m=_whole(low),
            max_ele_m=_whole(high),
        ),
        legs=legs,
        surfaces=[
            SurfaceShare(type=cast(SurfaceType, k), length_m=v)
            for k, v in tally(surface_keys, lengths, SURFACE_ORDER)
        ],
        sac_scale=[SacShare(value=k, length_m=v) for k, v in tally(sac_keys, lengths, SAC_ORDER)],
        trails_used=overlapping_trails(coords, trails),
        attribution=ATTRIBUTION,
    )
