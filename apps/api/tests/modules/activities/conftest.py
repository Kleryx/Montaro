"""Helpers for the activities tests: synthetic tracks with known distance and time."""

import uuid
from datetime import UTC, datetime
from typing import Any

from pyproj import Geod

GEOD = Geod(ellps="WGS84")
LON, LAT = 25.4570, 45.4040  # Bucegi
T0_MS = 1_780_000_000_000  # 2026-05-28T20:26:40Z
STEP_M = 10.0
STEP_S = 8  # 1.25 m/s: walking

Point = list[float | int | None]


def north_track(
    steps: int,
    *,
    step_m: float = STEP_M,
    step_s: float = STEP_S,
    start: tuple[float, float] = (LON, LAT),
    t0_ms: int = T0_MS,
    ele: Any = None,
    accuracy: float | None = 5.0,
) -> list[Point]:
    """`steps + 1` points going due north, `step_m` apart (geodesic), `step_s` seconds apart.
    `ele` is a function of the distance travelled, or None for no elevation."""
    points: list[Point] = []
    for i in range(steps + 1):
        lon, lat, _ = GEOD.fwd(start[0], start[1], 0.0, i * step_m)
        distance = i * step_m
        points.append(
            [
                round(lon, 7),
                round(lat, 7),
                None if ele is None else ele(distance),
                t0_ms + round(i * step_s * 1000),
                accuracy,
            ]
        )
    return points


def body(points: list[Point], **overrides: Any) -> dict[str, Any]:
    return {
        "client_id": str(uuid.uuid4()),
        "type": "hiking",
        "name": "Spre Omu",
        "started_at": datetime.fromtimestamp(points[0][3] / 1000, UTC).isoformat(),  # type: ignore[operator]
        "points": points,
        **overrides,
    }
