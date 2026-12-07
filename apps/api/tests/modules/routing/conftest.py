"""Helpers for the routing tests: a GraphHopper answer built from a few coordinates, and a
database stand-in so the tests run without MongoDB."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from montaro_api.core.db import Database, get_db
from montaro_api.modules.routing.settings import get_routing_settings
from pyproj import Geod

GH_URL = "http://graphhopper.test:8989"
ROUTE_URL = f"{GH_URL}/route"
URL = "/api/v1/routing/route"
GEOD = Geod(ellps="WGS84")

# Five segments of a real-looking climb near Cabana Caraiman (lon, lat, ele).
COORDS: list[list[float]] = [
    [25.4570, 45.4040, 1250.0],
    [25.4585, 45.4065, 1300.0],
    [25.4610, 45.4100, 1380.0],
    [25.4590, 45.4140, 1450.0],
    [25.4560, 45.4180, 1420.0],
    [25.4555, 45.4200, 1500.0],
]
SEGMENTS = [GEOD.inv(a[0], a[1], b[0], b[1])[2] for a, b in zip(COORDS, COORDS[1:], strict=False)]
WAYPOINTS = [
    {"lon": 25.4570, "lat": 45.4040},
    {"lon": 25.4610, "lat": 45.4100},
    {"lon": 25.4555, "lat": 45.4200},
]


def body(**overrides: Any) -> dict[str, Any]:
    return {"waypoints": WAYPOINTS, **overrides}


def gh_answer(**overrides: Any) -> dict[str, Any]:
    """What GraphHopper answers for `COORDS`; `overrides` replace whole keys of the path."""
    path: dict[str, Any] = {
        "distance": sum(SEGMENTS),
        "time": 5_400_000,
        "points": {"type": "LineString", "coordinates": COORDS},
        "snapped_waypoints": {
            "type": "LineString",
            "coordinates": [
                [25.4571, 45.4041, 1250.0],
                [25.4610, 45.4100, 1380.0],
                [25.4555, 45.4200, 1500.0],
            ],
        },
        "details": {
            "surface": [[0, 2, "asphalt"], [2, 3, "gravel"], [3, 5, "missing"]],
            "road_class": [
                [0, 2, "SECONDARY"],
                [2, 3, "TRACK"],
                [3, 4, "PATH"],
                [4, 5, "RESIDENTIAL"],
            ],
            "hike_rating": [[0, 1, 2], [1, 3, 0], [3, 5, 3]],
        },
    }
    path.update(overrides)
    return {"paths": [path]}


class _Cursor:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self.docs = docs

    async def to_list(self, length: int | None) -> list[dict[str, Any]]:
        return self.docs


class _Collection:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self.docs = docs
        self.queries: list[dict[str, Any]] = []

    def find(self, query: dict[str, Any], fields: dict[str, Any] | None = None) -> _Cursor:
        self.queries.append(query)
        return _Cursor(self.docs)


class FakeDb:
    """`db[collection].find(...).to_list()` answers with the given trails, whatever the query."""

    def __init__(self, trails: list[dict[str, Any]] | None = None) -> None:
        self.trails = _Collection(trails or [])

    def __getitem__(self, name: str) -> _Collection:
        assert name == "trails"
        return self.trails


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


@pytest.fixture
def fake_db(app: FastAPI) -> FakeDb:
    fake = FakeDb()
    app.dependency_overrides[get_db] = lambda: fake
    return fake


def use_trails(app: FastAPI, trails: list[dict[str, Any]]) -> FakeDb:
    fake = FakeDb(trails)
    app.dependency_overrides[get_db] = lambda: fake
    return fake


__all__ = ["Database", "FakeDb", "gh_answer", "body", "use_trails"]
