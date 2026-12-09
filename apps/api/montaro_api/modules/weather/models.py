"""Provider-independent forecast model. A value the provider does not give is `None`."""

from datetime import date, datetime

from pydantic import BaseModel


class ProviderInfo(BaseModel):
    id: str
    name: str
    attribution: str
    url: str
    # For a combined forecast: every provider whose data is in it, each with its own attribution.
    sources: list["ProviderInfo"] | None = None


class Hourly(BaseModel):
    time: datetime
    temperature_c: float | None = None
    apparent_temperature_c: float | None = None
    precipitation_mm: float | None = None
    precipitation_probability_pct: float | None = None
    wind_speed_kmh: float | None = None
    wind_gusts_kmh: float | None = None
    weather_code: int | None = None
    cape_jkg: float | None = None
    snow_depth_cm: float | None = None
    is_day: bool | None = None


class Daily(BaseModel):
    date: date
    temperature_min_c: float | None = None
    temperature_max_c: float | None = None
    precipitation_sum_mm: float | None = None
    wind_gusts_max_kmh: float | None = None
    # Lowest hourly freezing level of the day (Open-Meteo only; `None` when unknown).
    freezing_level_min_m: float | None = None
    sunrise: datetime | None = None
    sunset: datetime | None = None


class Forecast(BaseModel):
    provider: ProviderInfo
    # Model run time when the provider says it; Open-Meteo's response has none.
    generated_at: datetime | None = None
    hourly: list[Hourly]
    daily: list[Daily]
    # Freezing level at 12:00 (Romania) on the first requested day, when the provider has it.
    freezing_level_m: float | None = None
    # Cache validators (MET Norway): `Expires` and `Last-Modified` of the response.
    expires_at: datetime | None = None
    last_modified: str | None = None
