"""Response models of `GET /trails/{slug}/weather/week`."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from montaro_api.modules.weather.models import ProviderInfo

Flag = Literal["precipitation", "wind", "thunderstorm", "freezing"]


class WeekDay(BaseModel):
    date: date
    # The point the day is computed for: the highest point when the trail has a profile.
    point: Literal["highest", "start"]
    # WMO code of the hour closest to noon; `None` when the provider has none near it.
    weather_code: int | None = None
    temperature_min_c: float | None = None
    temperature_max_c: float | None = None
    precipitation_sum_mm: float | None = None
    wind_gusts_max_kmh: float | None = None
    # `None` when the provider has no hourly values for the day.
    thunderstorm_hours: int | None = None
    freezing_level_min_m: float | None = None
    flags: list[Flag]


class WeekWeather(BaseModel):
    provider: ProviderInfo
    generated_at: datetime | None = None
    fetched_at: datetime
    stale: bool
    days: list[WeekDay]
