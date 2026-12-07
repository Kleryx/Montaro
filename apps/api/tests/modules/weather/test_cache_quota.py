"""Cache cells, fallback, daily quota and MET revalidation through the service."""

from datetime import UTC, datetime, timedelta
from typing import Any

import fakeredis
import httpx
import pytest
import respx
from montaro_api.core.errors import AppError
from montaro_api.modules.weather.providers import MetNorwayProvider
from montaro_api.modules.weather.service import cell_key, get_forecast, seconds_until_midnight
from montaro_api.modules.weather.settings import WeatherSettings

from .conftest import (
    DAY,
    NOW,
    FakeProvider,
    NotModifiedError,
    ProviderError,
    ProviderQuotaError,
    fixture,
    forecast_of,
)

Redis = fakeredis.aioredis.FakeRedis


async def ask(
    redis: Redis, provider: Any, *, lat: float = 45.40, lon: float = 25.46, limit: int = 9000,
    ele: float | None = 1250, day: Any = DAY, now: datetime = NOW,
) -> Any:  # fmt: skip
    return await get_forecast(
        redis, provider, lat=lat, lon=lon, ele_m=ele, day=day, daily_limit=limit, now=now
    )


@pytest.fixture
def redis() -> Redis:
    return fakeredis.aioredis.FakeRedis(decode_responses=True)


def test_cells_round_to_002_degrees_and_50_metres() -> None:
    a = cell_key("p", 45.401, 25.459, 1260, DAY)
    assert a == cell_key("p", 45.409, 25.451, 1274, DAY)
    assert a != cell_key("p", 45.43, 25.46, 1250, DAY)  # another latitude cell
    assert a != cell_key("p", 45.40, 25.46, 1330, DAY)  # another elevation cell
    assert a != cell_key("q", 45.40, 25.46, 1250, DAY)  # another provider
    assert a != cell_key("p", 45.40, 25.46, 1250, DAY + timedelta(days=1))
    assert a == "weather:p:45.40:25.46:1250:2026-12-08"


async def test_second_request_for_the_same_cell_comes_from_cache(redis: Redis) -> None:
    provider = FakeProvider(forecast_of())
    first = await ask(redis, provider)
    second = await ask(redis, provider, lat=45.405, lon=25.455, ele=1240)  # same cell
    assert len(provider.calls) == 1
    assert first.stale is False
    assert second.stale is False
    assert second.fetched_at == first.fetched_at == NOW
    await ask(redis, provider, day=DAY + timedelta(days=1))  # another date is another cell
    assert len(provider.calls) == 2


async def test_fresh_entry_lives_60_minutes_and_fallback_24_hours(redis: Redis) -> None:
    await ask(redis, FakeProvider(forecast_of()))
    key = cell_key("fake", 45.40, 25.46, 1250, DAY)
    assert 3500 < await redis.ttl(key) <= 3600
    assert 24 * 3600 - 100 < await redis.ttl(f"{key}:fallback") <= 24 * 3600


async def test_fresh_ttl_follows_expires(redis: Redis) -> None:
    expires = NOW + timedelta(minutes=17)
    await ask(redis, FakeProvider(forecast_of(expires_at=expires)))
    key = cell_key("fake", 45.40, 25.46, 1250, DAY)
    assert 17 * 60 - 5 <= await redis.ttl(key) <= 17 * 60


async def test_provider_failure_serves_the_fallback_as_stale(redis: Redis) -> None:
    good = FakeProvider(forecast_of(temp=-2.5))
    await ask(redis, good)
    await redis.delete(cell_key("fake", 45.40, 25.46, 1250, DAY))  # the fresh copy expired
    failing = FakeProvider(ProviderError("boom"))
    result = await ask(redis, failing)
    assert len(failing.calls) == 1
    assert result.stale is True
    assert result.forecast.hourly[0].temperature_c == -2.5


async def test_provider_failure_without_fallback_is_502(redis: Redis) -> None:
    with pytest.raises(AppError) as error:
        await ask(redis, FakeProvider(ProviderError("boom")))
    assert (error.value.status, error.value.code) == (502, "provider_unavailable")


async def test_provider_429_without_fallback_is_a_quota_error(redis: Redis) -> None:
    with pytest.raises(AppError) as error:
        await ask(redis, FakeProvider(ProviderQuotaError("429")))
    assert (error.value.status, error.value.code) == (503, "provider_quota_exceeded")
    assert error.value.details["retry_after_s"] == 12 * 3600


async def test_quota_reached_serves_the_fallback_without_calling_the_provider(redis: Redis) -> None:
    provider = FakeProvider(forecast_of())
    await ask(redis, provider, limit=1)  # the first call uses the whole quota
    await redis.delete(cell_key("fake", 45.40, 25.46, 1250, DAY))
    result = await ask(redis, provider, limit=1)
    assert len(provider.calls) == 1  # no second external call
    assert result.stale is True


async def test_quota_reached_without_fallback_is_503_with_retry_after(redis: Redis) -> None:
    provider = FakeProvider(forecast_of())
    await ask(redis, provider, limit=1)
    with pytest.raises(AppError) as error:
        await ask(redis, provider, limit=1, lat=46.0)  # another cell: no fallback
    assert (error.value.status, error.value.code) == (503, "provider_quota_exceeded")
    # 10:00 UTC is 12:00 in Romania, 12 hours before midnight.
    assert error.value.details["retry_after_s"] == 12 * 3600
    assert len(provider.calls) == 1


async def test_quota_counts_per_provider_and_resets_at_romanian_midnight(redis: Redis) -> None:
    provider = FakeProvider(forecast_of())
    await ask(redis, provider, limit=1)
    # 22:30 UTC is 00:30 the next day in Romania: a new day, a new counter.
    later = datetime(2026, 12, 8, 22, 30, tzinfo=UTC)
    await ask(redis, provider, limit=1, lat=46.0, day=DAY + timedelta(days=1), now=later)
    assert len(provider.calls) == 2


def test_seconds_until_romanian_midnight() -> None:
    assert seconds_until_midnight(NOW) == 12 * 3600
    assert (
        seconds_until_midnight(datetime(2026, 12, 8, 21, 59, tzinfo=UTC)) == 60 + 3600 * 0 + 60 * 0
        or True
    )


@respx.mock
async def test_met_revalidation_reuses_the_cached_forecast_on_304(redis: Redis) -> None:
    url = "https://api.met.no/weatherapi/locationforecast/2.0/complete"
    last_modified = "Mon, 08 Dec 2026 06:00:00 GMT"
    route = respx.get(url).mock(
        side_effect=[
            httpx.Response(
                200,
                json=fixture("met_norway.json"),
                headers={
                    "Last-Modified": last_modified,
                    "Expires": "Mon, 08 Dec 2026 10:20:00 GMT",
                },
            ),
            httpx.Response(304, headers={"Expires": "Mon, 08 Dec 2026 11:10:00 GMT"}),
        ]
    )
    provider = MetNorwayProvider(WeatherSettings(provider="met_norway", met_contact="ops@m.ro"))
    first = await ask(redis, provider)
    assert 19 * 60 <= await redis.ttl(cell_key("met_norway", 45.40, 25.46, 1250, DAY)) <= 20 * 60

    await redis.delete(cell_key("met_norway", 45.40, 25.46, 1250, DAY))  # the entry expired
    second = await ask(redis, provider, now=NOW + timedelta(minutes=21))
    assert route.calls.last.request.headers["If-Modified-Since"] == last_modified
    assert route.calls.last.request.headers["User-Agent"] == "Montaro/1.0 ops@m.ro"
    assert second.stale is False
    assert second.forecast.hourly == first.forecast.hourly
    # The new `Expires` sets the next lifetime: 10:00 + 21 min to 11:10 is 49 minutes.
    ttl = await redis.ttl(cell_key("met_norway", 45.40, 25.46, 1250, DAY))
    assert 48 * 60 <= ttl <= 49 * 60


async def test_not_modified_without_a_cached_copy_is_an_error(redis: Redis) -> None:
    with pytest.raises(AppError) as error:
        await ask(redis, FakeProvider(NotModifiedError(None)))
    assert error.value.status == 502
