"""GET /api/v1/trails/{slug}/weather and GET /api/v1/weather/point."""

from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.ratelimit import rate_limit
from montaro_api.core.redis import redis_client
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.weather import trail_service
from montaro_api.modules.weather.point_schemas import PointWeather
from montaro_api.modules.weather.point_service import point_weather
from montaro_api.modules.weather.providers import WeatherProvider, get_provider
from montaro_api.modules.weather.settings import get_weather_settings
from montaro_api.modules.weather.trail_schemas import TrailWeather
from montaro_api.modules.weather.week_schemas import WeekWeather
from montaro_api.modules.weather.week_service import week_weather

router = APIRouter(tags=["weather"])


def current_time() -> datetime:
    return datetime.now(UTC)


def weather_provider() -> WeatherProvider:
    return get_provider(get_weather_settings())


@router.get(
    "/trails/{slug}/weather",
    response_model=TrailWeather,
    dependencies=[Depends(rate_limit("trail-weather", 30, 60))],
)
async def get_trail_weather(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    now: Annotated[datetime, Depends(current_time)],
    date: date | None = None,  # noqa: A002
) -> TrailWeather:
    """Forecast for the start, the highest point and the end of a trail, for one day from today
    to six days ahead (Romania time). Missing provider values are `null`; `stale` is true when the
    answer comes from the cache after the provider failed."""
    day = date or trail_service.today_ro(now)
    trail_service.check_date(day, now)
    trail = await get_active_trail_by_slug(db, slug)
    provider = weather_provider()
    return await trail_service.trail_weather(
        db,
        redis,
        provider,
        trail,
        day,
        daily_limit=get_weather_settings().daily_limit,
        now=now,
    )


@router.get(
    "/trails/{slug}/weather/week",
    response_model=WeekWeather,
    dependencies=[Depends(rate_limit("trail-weather-week", 30, 60))],
)
async def get_trail_weather_week(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    now: Annotated[datetime, Depends(current_time)],
) -> WeekWeather:
    """Seven days from today (Romania time) at the highest point of the trail, or at the start
    when the trail has no elevation profile. `flags` lists forecast signals only; days are not
    ranked. Missing values are `null`; `stale` is true when the cache answered after a failure."""
    trail = await get_active_trail_by_slug(db, slug)
    return await week_weather(
        db,
        redis,
        weather_provider(),
        trail,
        daily_limit=get_weather_settings().daily_limit,
        now=now,
    )


@router.get(
    "/weather/point",
    response_model=PointWeather,
    dependencies=[Depends(rate_limit("weather-point", 30, 60))],
)
async def get_point_weather(
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    now: Annotated[datetime, Depends(current_time)],
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
) -> PointWeather:
    """Seven days from today (Romania time) for a point in Romania: weather code at noon, minimum
    and maximum temperature. Also the nearest named peak or locality (`null` when there is none
    within 15 km). Missing values are `null`; `stale` is true when the cache answered after a
    failure."""
    return await point_weather(
        db,
        redis,
        weather_provider(),
        lat=lat,
        lon=lon,
        daily_limit=get_weather_settings().daily_limit,
        now=now,
    )
