"""Loop generation: tries three seeds and keeps the loop closest to the requested length.

The answer is the routing answer of #80 (same statistics, surfaces and trails) plus
`loop_length_deviation_pct`. The loop is an automatic proposal, not a recommendation.
"""

from typing import cast

from montaro_geo.elevation import (  # type: ignore[import-untyped,unused-ignore]
    ascent_descent,
    min_max,
)

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.routing import service as routing
from montaro_api.modules.routing.schemas import (
    Leg,
    LineStringGeometry,
    Profile,
    RouteStats,
    SacShare,
    SurfaceShare,
    SurfaceType,
    Waypoint,
)
from montaro_api.modules.routing.settings import RoutingSettings, get_routing_settings
from montaro_api.modules.routing_loop.client import request_loop
from montaro_api.modules.routing_loop.schemas import LoopResponse

ATTEMPTS = 3
MAX_DEVIATION_PCT = 25.0


def deviation_pct(length_m: float, target_m: int) -> float:
    return abs(length_m - target_m) / target_m * 100


def loop_length_m(path: dict[str, object]) -> float | None:
    """Geodesic length of a path, or None when it is not a line."""
    points = path.get("points")
    coords = points.get("coordinates") if isinstance(points, dict) else None
    if not isinstance(coords, list) or len(coords) < 2:
        return None
    return sum(routing.segment_lengths(coords))


async def generate_loop(
    db: Database,
    start: Waypoint,
    target_length_m: int,
    profile: Profile = "hiking",
    seed: int = 0,
    *,
    settings: RoutingSettings | None = None,
) -> LoopResponse:
    """The loop closest to `target_length_m` among seeds `seed`..`seed+2`, or an `AppError`."""
    settings = settings or get_routing_settings()
    best: tuple[float, dict[str, object]] | None = None
    last_error: AppError | None = None
    for attempt in range(ATTEMPTS):
        try:
            path = await request_loop(settings, profile, start, target_length_m, seed + attempt)
        except AppError as error:
            if error.code != "no_route":  # provider problems and unsnappable starts stop at once
                raise
            last_error = error
            continue
        length = loop_length_m(path)
        if length is None:
            last_error = AppError("no_route", 422, "No loop was found from this point.")
            continue
        deviation = deviation_pct(length, target_length_m)
        if best is None or deviation < best[0]:
            best = (deviation, path)
    if best is None or best[0] > MAX_DEVIATION_PCT:
        details = {} if best is None else {"deviation_pct": round(best[0], 1)}
        raise AppError(
            "no_loop_found",
            422,
            "No loop close enough to the requested length was found.",
            {**details, "max_deviation_pct": MAX_DEVIATION_PCT},
        ) from last_error
    deviation, path = best
    return await build_response(db, start, path, profile, deviation)


async def build_response(
    db: Database, start: Waypoint, path: dict[str, object], profile: str, deviation: float
) -> LoopResponse:
    """Same assembly as `routing.service.route`, for a path that starts and ends at `start`."""
    points = cast(dict[str, list[list[float]]], path["points"])
    coords = points["coordinates"]
    snapped_raw = path.get("snapped_waypoints")
    snapped_coords = (
        snapped_raw.get("coordinates") if isinstance(snapped_raw, dict) else None
    ) or []
    if not snapped_coords:
        raise AppError("routing_unavailable", 503, "The routing provider sent an invalid answer.")
    snaps = routing.snapped([start, start], {"coordinates": [snapped_coords[0], snapped_coords[0]]})

    lengths = routing.segment_lengths(coords)
    elevations = routing.elevations_of(coords)
    length_m = sum(lengths)
    ascent, descent = ascent_descent(elevations)
    low, high = min_max(elevations)

    provider_time = path.get("time")
    if profile in ("mtb", "bicycle") and isinstance(provider_time, int | float):
        total_duration: int | None = round(provider_time / 1000)
    else:
        total_duration = routing.duration_s(profile, length_m, ascent, descent)

    raw_details = path.get("details")
    details = raw_details if isinstance(raw_details, dict) else {}
    count = len(lengths)
    surfaces_raw = routing.per_segment(details.get("surface"), count)
    roads = routing.per_segment(details.get("road_class"), count)
    ratings = routing.per_segment(details.get("hike_rating"), count)
    surface_keys = [
        routing.classify_surface(s, r) for s, r in zip(surfaces_raw, roads, strict=True)
    ]
    sac_keys = [routing.sac_of(r) for r in ratings]

    trails = await routing.load_candidate_trails(db, coords)
    return LoopResponse(
        geometry=LineStringGeometry(coordinates=coords),
        waypoints_snapped=snaps,
        stats=RouteStats(
            length_m=round(length_m),
            ascent_m=routing._whole(ascent),
            descent_m=routing._whole(descent),
            duration_s=total_duration,
            min_ele_m=routing._whole(low),
            max_ele_m=routing._whole(high),
        ),
        legs=[
            Leg(
                length_m=round(length_m),
                duration_s=routing.duration_s(profile, length_m, ascent, descent),
                ascent_m=routing._whole(ascent),
                descent_m=routing._whole(descent),
            )
        ],
        surfaces=[
            SurfaceShare(type=cast(SurfaceType, k), length_m=v)
            for k, v in routing.tally(surface_keys, lengths, routing.SURFACE_ORDER)
        ],
        sac_scale=[
            SacShare(value=k, length_m=v)
            for k, v in routing.tally(sac_keys, lengths, routing.SAC_ORDER)
        ],
        trails_used=routing.overlapping_trails(coords, trails),
        attribution=routing.ATTRIBUTION,
        loop_length_deviation_pct=round(deviation, 1),
    )
