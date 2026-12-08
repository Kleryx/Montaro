"""Helpers for the loop tests: a GraphHopper round-trip answer and a database stand-in."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from montaro_api.core.db import get_db
from montaro_api.modules.routing.settings import get_routing_settings
from pyproj import Geod

GH_URL = "http://graphhopper.test:8989"
ROUTE_URL = f"{GH_URL}/route"
URL = "/api/v1/routing/loop"
GEOD = Geod(ellps="WGS84")
START = {"lon": 25.4570, "lat": 45.4040}


def loop_coords(scale: float) -> list[list[float]]:
    """A closed square-ish loop from START; `scale` grows or shrinks it."""
    lon, lat = START["lon"], START["lat"]
    d = 0.01 * scale
    corners = [(0, 0), (d, 0), (d, d), (0, d), (0, 0)]
    return [[lon + a, lat + b, 1250.0 + 10 * i] for i, (a, b) in enumerate(corners)]


def length_of(coords: list[list[float]]) -> float:
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    return float(sum(GEOD.line_lengths(lons, lats)))


def gh_loop(scale: float) -> dict[str, Any]:
    coords = loop_coords(scale)
    return {
        "paths": [
            {
                "distance": length_of(coords),
                "time": 3_600_000,
                "points": {"type": "LineString", "coordinates": coords},
                "snapped_waypoints": {"type": "LineString", "coordinates": [coords[0]]},
                "details": {
                    "surface": [[0, 4, "gravel"]],
                    "road_class": [[0, 4, "TRACK"]],
                    "hike_rating": [[0, 4, 1]],
                },
            }
        ]
    }


class _Cursor:
    async def to_list(self, length: int | None) -> list[dict[str, Any]]:
        return []


class _Collection:
    def find(self, query: dict[str, Any], fields: dict[str, Any] | None = None) -> _Cursor:
        return _Cursor()


class FakeDb:
    def __getitem__(self, name: str) -> _Collection:
        assert name == "trails"
        return _Collection()


def body(**overrides: Any) -> dict[str, Any]:
    return {"start": START, "target_length_m": 5000, **overrides}


@pytest.fixture(autouse=True)
def gh_configured(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("MONTARO_ROUTING_GH_URL", GH_URL)
    get_routing_settings.cache_clear()
    yield
    get_routing_settings.cache_clear()


@pytest.fixture
def gh_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONTARO_ROUTING_GH_URL", "")
    get_routing_settings.cache_clear()


@pytest.fixture(autouse=True)
def fake_db(app: FastAPI) -> FakeDb:
    fake = FakeDb()
    app.dependency_overrides[get_db] = lambda: fake
    return fake
