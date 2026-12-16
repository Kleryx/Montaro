"""Seven-day overview of a trail: one forecast at the highest point (or the start).

The overview only flags forecast signals; it never ranks days or calls one good or safe.
"""

from datetime import UTC, date, datetime, timedelta

from redis.asyncio import Redis

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.weather import service, trail_service
from montaro_api.modules.weather.models import Daily, Forecast, Hourly
from montaro_api.modules.weather.point_service import noon_code
from montaro_api.modules.weather.providers import RO_TZ, WeatherProvider
from montaro_api.modules.weather.week_schemas import Flag, WeekDay, WeekWeather

DAYS = 7
# Same thresholds as the mountain risks of the web app (issue #204).
PRECIPITATION_MM = 5.0
GUSTS_KMH = 60.0
STORM_CODES = (95, 96, 99)
STORM_CAPE_JKG = 1000.0
STORM_PROBABILITY_PCT = 40.0


def is_storm_hour(hour: Hourly) -> bool:
    if hour.weather_code in STORM_CODES:
        return True
    return (
        hour.cape_jkg is not None
        and hour.precipitation_probability_pct is not None
        and hour.cape_jkg >= STORM_CAPE_JKG
        and hour.precipitation_probability_pct >= STORM_PROBABILITY_PCT
    )


def storm_hours(forecast: Forecast, day: date) -> int | None:
    rows = [h for h in forecast.hourly if h.time.astimezone(RO_TZ).date() == day]
    if not rows:
        return None
    return sum(1 for h in rows if is_storm_hour(h))


def day_flags(daily: Daily, storms: int | None, ele_m: float | None) -> list[Flag]:
    """Signals of one day. A missing value never raises a flag."""
    flags: list[Flag] = []
    if daily.precipitation_sum_mm is not None and daily.precipitation_sum_mm >= PRECIPITATION_MM:
        flags.append("precipitation")
    if daily.wind_gusts_max_kmh is not None and daily.wind_gusts_max_kmh >= GUSTS_KMH:
        flags.append("wind")
    if storms is not None and storms >= 1:
        flags.append("thunderstorm")
    if (
        daily.freezing_level_min_m is not None
        and ele_m is not None
        and daily.freezing_level_min_m < ele_m
    ):
        flags.append("freezing")
    return flags


def build_days(forecast: Forecast, point: str, ele_m: float | None, first: date) -> list[WeekDay]:
    by_date = {d.date: d for d in forecast.daily}
    days: list[WeekDay] = []
    for offset in range(DAYS):
        day = first + timedelta(days=offset)
        daily = by_date.get(day, Daily(date=day))
        storms = storm_hours(forecast, day)
        days.append(
            WeekDay(
                date=day,
                point="highest" if point == "highest" else "start",
                weather_code=noon_code(forecast, day),
                temperature_min_c=daily.temperature_min_c,
                temperature_max_c=daily.temperature_max_c,
                precipitation_sum_mm=daily.precipitation_sum_mm,
                wind_gusts_max_kmh=daily.wind_gusts_max_kmh,
                thunderstorm_hours=storms,
                freezing_level_min_m=daily.freezing_level_min_m,
                flags=day_flags(daily, storms, ele_m),
            )
        )
    return days


async def week_weather(
    db: Database,
    redis: Redis,
    provider: WeatherProvider,
    trail: Document,
    *,
    daily_limit: int,
    now: datetime | None = None,
) -> WeekWeather:
    now = now or datetime.now(UTC)
    points = trail_service.key_points(trail, await trail_service.load_profile(db, trail))
    chosen = next((p for p in points if p.kind == "highest"), None) or next(
        (p for p in points if p.kind == "start"), None
    )
    if chosen is None:
        raise AppError("trail_geometry_missing", 404, "The trail has no geometry.")
    first = trail_service.today_ro(now)
    result = await service.get_forecast(
        redis,
        provider,
        lat=chosen.lat,
        lon=chosen.lon,
        ele_m=chosen.ele_m,
        day=first,
        daily_limit=daily_limit,
        now=now,
        days=DAYS,
    )
    forecast = result.forecast
    return WeekWeather(
        provider=forecast.provider,
        generated_at=forecast.generated_at,
        fetched_at=result.fetched_at,
        stale=result.stale,
        days=build_days(forecast, chosen.kind, chosen.ele_m, first),
    )
