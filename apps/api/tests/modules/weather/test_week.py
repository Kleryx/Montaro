"""GET /api/v1/trails/{slug}/weather/week: seven days at the highest point, with signals."""

from datetime import date, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.weather import router as weather_router
from montaro_api.modules.weather.models import Daily, Forecast, Hourly
from montaro_api.modules.weather.providers import RO_TZ
from montaro_api.modules.weather.week_service import day_flags, storm_hours

from .conftest import DAY, NOW, FakeProvider, ProviderError, forecast_of
from .test_trail_weather import make_trail

# --- pure functions (no database) ---


def flags(**fields: Any) -> list[str]:
    ele = fields.pop("ele_m", 1800.0)
    storms = fields.pop("storms", None)
    return list(day_flags(Daily(date=DAY, **fields), storms, ele))


def test_precipitation_flag_at_the_limit() -> None:
    assert flags(precipitation_sum_mm=5.0) == ["precipitation"]
    assert flags(precipitation_sum_mm=4.9) == []


def test_wind_flag_at_the_limit() -> None:
    assert flags(wind_gusts_max_kmh=60.0) == ["wind"]
    assert flags(wind_gusts_max_kmh=59.9) == []


def test_thunderstorm_flag_needs_one_hour() -> None:
    assert flags(storms=1) == ["thunderstorm"]
    assert flags(storms=0) == []
    assert flags(storms=None) == []


def test_freezing_flag_when_the_level_is_below_the_point() -> None:
    assert flags(freezing_level_min_m=1799.0) == ["freezing"]
    assert flags(freezing_level_min_m=1800.0) == []
    assert flags(freezing_level_min_m=1000.0, ele_m=None) == []


def test_missing_values_raise_no_flag() -> None:
    assert flags() == []


def hour(h: int, **fields: Any) -> Hourly:
    return Hourly(time=datetime(2026, 12, 8, h, tzinfo=RO_TZ), **fields)


def test_storm_hours_count_codes_and_cape() -> None:
    forecast = Forecast(
        provider=FakeProvider.info,
        hourly=[
            hour(12, weather_code=95),
            hour(13, weather_code=96),
            hour(14, cape_jkg=1000.0, precipitation_probability_pct=40.0),
            hour(15, cape_jkg=999.0, precipitation_probability_pct=40.0),
            hour(16, cape_jkg=1000.0, precipitation_probability_pct=39.0),
            hour(17, cape_jkg=1500.0),
        ],
        daily=[],
    )
    assert storm_hours(forecast, DAY) == 3
    assert storm_hours(forecast, DAY + timedelta(days=1)) is None


# --- the endpoint ---


class WeekProvider(FakeProvider):
    """Remembers the number of days asked for."""

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast:
        self.days = days
        return await super().forecast(
            lat, lon, ele_m, start_date, days, if_modified_since=if_modified_since
        )


def week_forecast() -> Forecast:
    days = [DAY + timedelta(days=i) for i in range(7)]
    daily = [
        Daily(
            date=day,
            temperature_min_c=-3.0,
            temperature_max_c=4.0,
            precipitation_sum_mm=5.0 if i == 0 else 0.0,
            wind_gusts_max_kmh=60.0 if i == 1 else 20.0,
            freezing_level_min_m=1500.0 if i == 2 else 3000.0,
        )
        for i, day in enumerate(days)
    ]
    # Day 3 has a storm hour; day 5 has no hourly values at all.
    hourly = [Hourly(time=datetime(2026, 12, 11, 15, tzinfo=RO_TZ), weather_code=95)]
    hourly += [
        Hourly(time=datetime(2026, 12, 8 + i, 15, tzinfo=RO_TZ), weather_code=1)
        for i in (0, 1, 2, 4)  # day 5 has no hourly values
    ]
    return Forecast(provider=FakeProvider.info, hourly=hourly, daily=daily)


@pytest.fixture
def week_provider(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> WeekProvider:
    fake = WeekProvider(week_forecast())
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    return fake


async def week(client: AsyncClient, slug: str) -> Any:
    return await client.get(f"/api/v1/trails/{slug}/weather/week")


async def test_week_uses_the_highest_point_and_computes_signals(
    client: AsyncClient, db: Database, week_provider: WeekProvider
) -> None:
    trail = await make_trail(db)
    response = await week(client, trail["slug"])
    assert response.status_code == 200
    body = response.json()
    assert body["provider"]["id"] == "fake"
    assert body["stale"] is False
    assert len(week_provider.calls) == 1
    assert week_provider.calls[0]["ele_m"] == 1800.0
    assert week_provider.days == 7
    days = body["days"]
    assert [d["date"] for d in days] == [(DAY + timedelta(days=i)).isoformat() for i in range(7)]
    assert {d["point"] for d in days} == {"highest"}
    assert [d["flags"] for d in days] == [
        ["precipitation"],
        ["wind"],
        ["freezing"],
        ["thunderstorm"],
        [],
        [],
        [],
    ]
    assert days[3]["thunderstorm_hours"] == 1
    assert days[5]["thunderstorm_hours"] is None  # no hourly values: unknown, not 0
    assert days[0]["temperature_max_c"] == 4.0


async def test_without_a_profile_the_start_point_is_used(
    client: AsyncClient, db: Database, week_provider: WeekProvider
) -> None:
    trail = await make_trail(db, profile=False)
    body = (await week(client, trail["slug"])).json()
    assert {d["point"] for d in body["days"]} == {"start"}
    # The start has no known elevation: the freezing signal cannot be computed.
    assert all("freezing" not in d["flags"] for d in body["days"])


async def test_days_without_provider_values_are_null(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = WeekProvider(forecast_of())
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    day = (await week(client, trail["slug"])).json()["days"][0]
    assert day["temperature_max_c"] is None
    assert day["precipitation_sum_mm"] is None
    assert day["flags"] == []


async def test_provider_failure_is_an_explicit_error(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = WeekProvider(ProviderError("down"))
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[weather_router.current_time] = lambda: NOW
    trail = await make_trail(db)
    response = await week(client, trail["slug"])
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_unavailable"


async def test_week_missing_trail_is_404(
    client: AsyncClient, db: Database, week_provider: WeekProvider
) -> None:
    assert (await week(client, "nu-exista")).status_code == 404
    assert week_provider.calls == []
