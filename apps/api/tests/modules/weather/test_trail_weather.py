"""GET /api/v1/trails/{slug}/weather: key points of a trail, one forecast each."""

from datetime import timedelta
from typing import Any

import fakeredis
import pytest
from factories import poi_factory, trail_factory
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_profile.service import ProfileData
from montaro_api.modules.weather import router as weather_router
from montaro_api.modules.weather import trail_service

from .conftest import DAY, NOW, FakeProvider, ProviderError, ProviderQuotaError, forecast_of

LINE = [[25.45, 45.40], [25.47, 45.40]]  # about 1.56 km
LENGTH = 1564.0
LOOP_LINE = [[25.45, 45.40], [25.46, 45.40], [25.46, 45.41], [25.45, 45.41], [25.45, 45.40]]
SHORT_LINE = [[25.45, 45.40], [25.453, 45.40]]  # about 235 m


def geometry(line: list[list[float]] = LINE) -> dict[str, Any]:
    return {"type": "MultiLineString", "coordinates": [line]}


def profile_data(elevations: list[float | None] | None = None) -> ProfileData:
    return ProfileData(
        20, [0.0, 500.0, 1000.0, LENGTH], elevations or [1000.0, 1800.0, 1500.0, 1200.0], [(0, 3)]
    )


async def make_trail(
    db: Database, line: list[list[float]] = LINE, profile: bool = True, **fields: Any
) -> Document:
    trail = await trail_factory(db, geom=geometry(line), **fields)
    if profile:
        data = profile_data()
        await db[m.TRAIL_PROFILES].insert_one(
            {
                "_id": trail["_id"],
                "sample_interval_m": 20,
                "distances_m": data.distances_m,
                "elevations_m": data.elevations_m,
                "parts": [{"start_index": 0, "end_index": 3}],
            }
        )
    return trail


@pytest.fixture
def provider(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> FakeProvider:
    fake = FakeProvider(forecast_of())
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    return fake


async def ask(client: AsyncClient, slug: str, day: Any = DAY) -> Any:
    return await client.get(f"/api/v1/trails/{slug}/weather", params={"date": day.isoformat()})


# --- pure functions (no database) ---


def test_highest_point_is_located_along_the_geometry() -> None:
    trail = {"geom": geometry(), "is_loop": False}
    points = trail_service.key_points(trail, profile_data())
    assert [p.kind for p in points] == ["start", "highest", "end"]
    assert [p.ele_m for p in points] == [1000.0, 1800.0, 1200.0]
    highest = points[1]
    assert highest.lon == pytest.approx(25.45 + 0.02 * 500 / LENGTH, abs=1e-4)
    assert highest.lat == pytest.approx(45.40)


def test_highest_ignores_unknown_elevations() -> None:
    data = profile_data([1000.0, None, 1500.0, 1200.0])
    assert trail_service.highest_index(data) == 2
    assert trail_service.highest_index(profile_data([None, None, None, None])) is None


def test_loop_geometry_has_only_start_and_highest() -> None:
    trail = {"geom": geometry(LOOP_LINE), "is_loop": True}
    points = trail_service.key_points(trail, profile_data())
    assert [p.kind for p in points] == ["start", "highest"]


def test_end_is_missing_when_close_to_the_start() -> None:
    trail = {"geom": geometry(SHORT_LINE), "is_loop": False}
    assert [p.kind for p in trail_service.key_points(trail, None)] == ["start"]


def test_no_profile_means_no_highest_and_no_elevations() -> None:
    trail = {"geom": geometry(), "is_loop": False}
    points = trail_service.key_points(trail, None)
    assert [p.kind for p in points] == ["start", "end"]
    assert [p.ele_m for p in points] == [None, None]


# --- the endpoint ---


async def test_linear_trail_has_three_points(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db)
    response = await ask(client, trail["slug"])
    assert response.status_code == 200
    body = response.json()
    assert body["date"] == DAY.isoformat()
    assert body["provider"]["id"] == "fake"
    assert body["stale"] is False
    assert body["fetched_at"] is not None
    assert [p["kind"] for p in body["points"]] == ["start", "highest", "end"]
    assert [p["ele_m"] for p in body["points"]] == [1000.0, 1800.0, 1200.0]
    assert len(provider.calls) == 3
    assert [c["ele_m"] for c in provider.calls] == [1000.0, 1800.0, 1200.0]
    assert body["points"][0]["hourly"][0]["temperature_c"] == -2.5


async def test_missing_provider_values_are_null(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db)
    point = (await ask(client, trail["slug"])).json()["points"][0]
    assert point["daily"]["temperature_max_c"] is None
    assert point["freezing_level_m"] is None
    assert point["hourly"][0]["wind_gusts_kmh"] is None


async def test_loop_has_only_start_and_highest(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db, LOOP_LINE, is_loop=True)
    body = (await ask(client, trail["slug"])).json()
    assert [p["kind"] for p in body["points"]] == ["start", "highest"]
    assert len(provider.calls) == 2


async def test_without_a_profile_there_is_no_highest_point(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db, profile=False)
    response = await ask(client, trail["slug"])
    assert response.status_code == 200
    points = response.json()["points"]
    assert [p["kind"] for p in points] == ["start", "end"]
    assert [p["ele_m"] for p in points] == [None, None]


async def test_point_name_is_the_nearest_named_poi_within_300_m(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db)
    near = {"type": "Point", "coordinates": [25.451, 45.40]}  # about 78 m from the start
    far = {"type": "Point", "coordinates": [25.45, 45.4035]}  # about 390 m from the start
    await poi_factory(db, name="Cabana Start", geom=far)
    await poi_factory(db, name="Izvorul", geom=near)
    await poi_factory(db, name=None, geom={"type": "Point", "coordinates": [25.4501, 45.40]})
    await poi_factory(db, name="Retras", status="retired", geom=near)
    points = (await ask(client, trail["slug"])).json()["points"]
    assert points[0]["name"] == "Izvorul"
    assert points[1]["name"] is None
    assert points[2]["name"] is None


@pytest.mark.parametrize("offset", [-1, 7])
async def test_date_out_of_range_is_422(
    client: AsyncClient, db: Database, provider: FakeProvider, offset: int
) -> None:
    trail = await make_trail(db)
    response = await ask(client, trail["slug"], DAY + timedelta(days=offset))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "date_out_of_range"
    assert provider.calls == []


async def test_last_day_of_the_window_is_accepted(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db)
    assert (await ask(client, trail["slug"], DAY + timedelta(days=6))).status_code == 200


async def test_a_failing_point_fails_the_whole_answer(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeProvider(forecast_of(), ProviderError("down"))
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    response = await ask(client, trail["slug"])
    assert response.status_code == 502
    body = response.json()
    assert body["error"]["code"] == "provider_unavailable"
    assert "points" not in body


async def test_quota_error_carries_retry_after(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeProvider(ProviderQuotaError("limit"))
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    response = await ask(client, trail["slug"])
    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "provider_quota_exceeded"
    assert error["details"]["retry_after_s"] > 0


async def test_provider_not_configured_is_503(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    def missing() -> Any:
        raise AppError("provider_not_configured", 503, "No weather provider is configured.")

    monkeypatch.setattr(weather_router, "weather_provider", missing)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    response = await ask(client, trail["slug"])
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


async def test_stale_when_served_from_the_fallback(
    client: AsyncClient,
    db: Database,
    app: FastAPI,
    fake_redis: fakeredis.aioredis.FakeRedis,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeProvider(forecast_of(), forecast_of(), forecast_of(), ProviderError("down"))
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    assert (await ask(client, trail["slug"])).json()["stale"] is False
    for key in await fake_redis.keys("weather:fake:*"):
        if not key.endswith(":fallback"):
            await fake_redis.delete(key)
    response = await ask(client, trail["slug"])
    assert response.status_code == 200
    assert response.json()["stale"] is True


async def test_missing_trail_is_404(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    response = await ask(client, "nu-exista")
    assert response.status_code == 404
    assert provider.calls == []


async def test_retired_trail_is_410(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    trail = await make_trail(db, status="retired")
    response = await ask(client, trail["slug"])
    assert response.status_code == 410
    assert response.json()["error"]["code"] == "trail_retired"


async def test_rate_limit_is_30_per_minute(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    codes = [(await ask(client, "nu-exista")).status_code for _ in range(31)]
    assert codes[:30] == [404] * 30
    assert codes[30] == 429
