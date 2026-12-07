"""Helpers for the plans tests: a simulated `route(...)` and request bodies."""

from typing import Any

import pytest
from montaro_api.core.errors import AppError
from montaro_api.modules.routing.schemas import (
    Leg,
    LineStringGeometry,
    RouteResponse,
    RouteStats,
    SnappedWaypoint,
)

WAYPOINTS = [{"lon": 25.4570, "lat": 45.4040}, {"lon": 25.4555, "lat": 45.4200}]
# lon, lat, ele: a short climb near Cabana Caraiman.
COORDS = [
    [25.4570, 45.4040, 1250.0],
    [25.4610, 45.4100, 1380.0],
    [25.4555, 45.4200, 1500.0],
]
ROUTED = [[25.4571, 45.4041, 1251.0], [25.4560, 45.4120, 1400.0], [25.4556, 45.4199, 1490.0]]


def plan_body(**overrides: Any) -> dict[str, Any]:
    return {"name": "Spre Caraiman", "waypoints": WAYPOINTS, "geometry": None, **overrides}


class RouteSpy:
    """Stands in for `routing.service.route`: records the calls, answers `ROUTED` or fails."""

    def __init__(self) -> None:
        self.calls: list[tuple[list[Any], str]] = []
        self.error: AppError | None = None

    async def __call__(
        self, db: Any, waypoints: list[Any], profile: str = "hiking"
    ) -> RouteResponse:
        self.calls.append((waypoints, profile))
        if self.error is not None:
            raise self.error
        return RouteResponse(
            geometry=LineStringGeometry(coordinates=ROUTED),
            waypoints_snapped=[
                SnappedWaypoint(lon=w.lon, lat=w.lat, snap_distance_m=1) for w in waypoints
            ],
            stats=RouteStats(
                length_m=1234,
                ascent_m=240,
                descent_m=1,
                duration_s=3600,
                min_ele_m=1251,
                max_ele_m=1490,
            ),
            legs=[Leg(length_m=1234, duration_s=3600)],
            surfaces=[],
            sac_scale=[],
            trails_used=[],
            attribution=[],
        )


@pytest.fixture
def routing(monkeypatch: pytest.MonkeyPatch) -> RouteSpy:
    spy = RouteSpy()
    monkeypatch.setattr("montaro_api.modules.plans.service.route", spy)
    return spy
