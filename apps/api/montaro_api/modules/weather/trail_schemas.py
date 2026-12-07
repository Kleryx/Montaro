"""Response models of `GET /trails/{slug}/weather`."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from montaro_api.modules.weather.models import Daily, Hourly, ProviderInfo


class PointForecast(BaseModel):
    kind: Literal["start", "highest", "end"]
    name: str | None = None
    lon: float
    lat: float
    ele_m: float | None = None
    hourly: list[Hourly]
    daily: Daily | None = None
    freezing_level_m: float | None = None


class TrailWeather(BaseModel):
    date: date
    provider: ProviderInfo
    # Model run time of the oldest forecast used, when the provider says it.
    generated_at: datetime | None = None
    # When the oldest of the point forecasts was fetched from the provider.
    fetched_at: datetime
    stale: bool
    points: list[PointForecast]
