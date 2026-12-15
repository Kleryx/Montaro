"""Seven-day forecast for any point in Romania (the centre of the explore map)."""

from datetime import UTC, date, datetime, timedelta

from redis.asyncio import Redis

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.pois.service import nearby_pois
from montaro_api.modules.weather import service, trail_service
from montaro_api.modules.weather.models import Forecast
from montaro_api.modules.weather.point_schemas import PointDay, PointPlace, PointWeather
from montaro_api.modules.weather.providers import RO_TZ, WeatherProvider

DAYS = 7
PLACE_RADIUS_M = 15000
# A rough box around Romania: Montaro does not give forecasts outside the country.
LAT_RANGE = (43.4, 48.4)
LON_RANGE = (20.1, 29.9)


def check_point(lat: float, lon: float) -> None:
    if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]):
        raise AppError(
            "point_outside_romania",
            422,
            "The point is outside Romania.",
        )


async def nearest_place(db: Database, lat: float, lon: float) -> PointPlace | None:
    """The nearest named peak or locality within 15 km; nothing is guessed when there is none."""
    items = await nearby_pois(db, lon, lat, PLACE_RADIUS_M, ["peak", "place"], 20)
    for item in items:
        if item.name and item.category in ("peak", "place"):
            return PointPlace(
                name=item.name,
                category="peak" if item.category == "peak" else "place",
                distance_m=item.distance_m,
            )
    return None


def noon_code(forecast: Forecast, day: date) -> int | None:
    for hour in forecast.hourly:
        local = hour.time.astimezone(RO_TZ)
        if local.date() == day and local.hour == 12:
            return hour.weather_code
    return None


def build_days(forecast: Forecast, first: date) -> list[PointDay]:
    by_date = {d.date: d for d in forecast.daily}
    days: list[PointDay] = []
    for offset in range(DAYS):
        day = first + timedelta(days=offset)
        daily = by_date.get(day)
        days.append(
            PointDay(
                date=day,
                weather_code=noon_code(forecast, day),
                temperature_min_c=daily.temperature_min_c if daily else None,
                temperature_max_c=daily.temperature_max_c if daily else None,
            )
        )
    return days


async def point_weather(
    db: Database,
    redis: Redis,
    provider: WeatherProvider,
    *,
    lat: float,
    lon: float,
    daily_limit: int,
    now: datetime | None = None,
) -> PointWeather:
    check_point(lat, lon)
    now = now or datetime.now(UTC)
    first = trail_service.today_ro(now)
    result = await service.get_forecast(
        redis,
        provider,
        lat=lat,
        lon=lon,
        ele_m=None,
        day=first,
        daily_limit=daily_limit,
        now=now,
        days=DAYS,
    )
    forecast = result.forecast
    return PointWeather(
        lat=lat,
        lon=lon,
        place=await nearest_place(db, lat, lon),
        provider=forecast.provider,
        generated_at=forecast.generated_at,
        fetched_at=result.fetched_at,
        stale=result.stale,
        days=build_days(forecast, first),
    )
