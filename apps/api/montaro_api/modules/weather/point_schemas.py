"""Response models of `GET /weather/point`."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from montaro_api.modules.weather.models import ProviderInfo


class PointPlace(BaseModel):
    """The nearest named peak or locality; `None` on the response when there is none nearby."""

    name: str
    category: Literal["peak", "place"]
    distance_m: int


class PointDay(BaseModel):
    date: date
    # WMO code of the 12:00 (Romania) hour; `None` when the provider has no hourly values.
    weather_code: int | None = None
    temperature_min_c: float | None = None
    temperature_max_c: float | None = None


class PointWeather(BaseModel):
    lat: float
    lon: float
    place: PointPlace | None = None
    provider: ProviderInfo
    generated_at: datetime | None = None
    fetched_at: datetime
    stale: bool
    days: list[PointDay]
