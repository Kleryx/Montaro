"""Forecast service: Redis cache, last-good fallback and a daily quota per provider.

Cache key: provider + latitude/longitude rounded to 0.02° + elevation rounded to 50 m + date.
A fresh entry lives 60 minutes (Open-Meteo) or until the provider's `Expires` (MET Norway);
the last value is kept 24 hours as the fallback, served with `stale = true` when the provider
fails or the daily quota is used up.
"""

import math
from datetime import UTC, date, datetime, timedelta

from pydantic import BaseModel
from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core.errors import AppError
from montaro_api.modules.weather.models import Forecast
from montaro_api.modules.weather.providers import (
    RO_TZ,
    NotModifiedError,
    ProviderError,
    ProviderQuotaError,
    WeatherProvider,
)

FRESH_TTL_S = 3600
FALLBACK_TTL_S = 24 * 3600
MIN_TTL_S = 60


class Result(BaseModel):
    forecast: Forecast
    fetched_at: datetime
    stale: bool = False


def cell_key(
    provider_id: str, lat: float, lon: float, ele_m: float | None, day: date, days: int = 1
) -> str:
    """`lat`/`lon` rounded to 0.02°, elevation to 50 m; a multi-day forecast has its own entry."""
    lat_cell = round(round(lat / 0.02) * 0.02, 2)
    lon_cell = round(round(lon / 0.02) * 0.02, 2)
    ele_cell = "na" if ele_m is None else str(int(round(ele_m / 50) * 50))
    key = f"weather:{provider_id}:{lat_cell:.2f}:{lon_cell:.2f}:{ele_cell}:{day.isoformat()}"
    return key if days == 1 else f"{key}:d{days}"


def ro_now(now: datetime | None = None) -> datetime:
    return (now or datetime.now(UTC)).astimezone(RO_TZ)


def seconds_until_midnight(now: datetime) -> int:
    local = ro_now(now)
    midnight = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return max(1, math.ceil((midnight - local).total_seconds()))


async def _read(redis: Redis, key: str) -> Result | None:
    raw = await redis.get(key)
    return Result.model_validate_json(raw) if raw else None


async def _write(redis: Redis, key: str, result: Result, ttl: int) -> None:
    await redis.set(key, result.model_dump_json(), ex=max(ttl, MIN_TTL_S))


async def _count_call(redis: Redis, provider_id: str, now: datetime) -> int:
    """Calls made today (Romania's day) to this provider, counting the one being made."""
    key = f"weather:quota:{provider_id}:{ro_now(now).date().isoformat()}"
    count = int(await redis.incr(key))
    if count == 1:
        await redis.expire(key, seconds_until_midnight(now) + 3600)
    return count


def _stale(fallback: Result) -> Result:
    return fallback.model_copy(update={"stale": True})


async def get_forecast(
    redis: Redis,
    provider: WeatherProvider,
    *,
    lat: float,
    lon: float,
    ele_m: float | None,
    day: date,
    daily_limit: int,
    now: datetime | None = None,
    days: int = 1,
) -> Result:
    now = now or datetime.now(UTC)
    key = cell_key(provider.info.id, lat, lon, ele_m, day, days)
    fallback_key = f"{key}:fallback"
    try:
        fresh = await _read(redis, key)
        if fresh is not None:
            return fresh
        fallback = await _read(redis, fallback_key)
        return await _fetch(
            redis,
            provider,
            key,
            fallback_key,
            fallback,
            lat,
            lon,
            ele_m,
            day,
            daily_limit,
            now,
            days,
        )
    except RedisError as exc:
        raise AppError("provider_unavailable", 502, "The weather cache is unavailable.") from exc


async def _fetch(
    redis: Redis,
    provider: WeatherProvider,
    key: str,
    fallback_key: str,
    fallback: Result | None,
    lat: float,
    lon: float,
    ele_m: float | None,
    day: date,
    daily_limit: int,
    now: datetime,
    days: int,
) -> Result:
    if await _count_call(redis, provider.info.id, now) > daily_limit:
        if fallback is not None:
            return _stale(fallback)
        raise AppError(
            "provider_quota_exceeded",
            503,
            "The weather provider's daily limit was reached.",
            {"retry_after_s": seconds_until_midnight(now)},
        )
    validator = fallback.forecast.last_modified if fallback else None
    try:
        forecast = await provider.forecast(lat, lon, ele_m, day, days, if_modified_since=validator)
    except NotModifiedError as unchanged:
        if fallback is None:
            raise AppError("provider_unavailable", 502, "The weather provider failed.") from None
        ttl = _ttl(unchanged.expires_at, now)
        renewed = Result(forecast=fallback.forecast, fetched_at=now)
        if unchanged.expires_at:
            renewed.forecast.expires_at = unchanged.expires_at
        await _write(redis, key, renewed, ttl)
        await _write(redis, fallback_key, renewed, FALLBACK_TTL_S)
        return renewed
    except ProviderQuotaError:
        if fallback is not None:
            return _stale(fallback)
        raise AppError(
            "provider_quota_exceeded",
            503,
            "The weather provider's limit was reached.",
            {"retry_after_s": seconds_until_midnight(now)},
        ) from None
    except ProviderError:
        if fallback is not None:
            return _stale(fallback)
        raise AppError(
            "provider_unavailable", 502, "The weather provider is not responding."
        ) from None
    result = Result(forecast=forecast, fetched_at=now)
    await _write(redis, key, result, _ttl(forecast.expires_at, now))
    await _write(redis, fallback_key, result, FALLBACK_TTL_S)
    return result


def _ttl(expires_at: datetime | None, now: datetime) -> int:
    """60 minutes, or until the provider's `Expires` when it gives one."""
    if expires_at is None:
        return FRESH_TTL_S
    return max(MIN_TTL_S, math.ceil((expires_at - now).total_seconds()))
