"""Weather settings, read from `MONTARO_WEATHER_*` environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class WeatherSettings(BaseSettings):
    model_config = module_settings_config("weather")

    provider: Literal["open_meteo", "met_norway", "none"] = "none"
    # A second provider that fills what the first one lacks (MET Norway has no gusts, chance of
    # rain or freezing level for Romania). Open-Meteo's free API is for non-commercial use only:
    # in production it needs `open_meteo_api_key` (paid plan) or a self-hosted instance.
    fill_from: Literal["open_meteo", "none"] = "none"
    open_meteo_api_key: str | None = None
    # Base address of a self-hosted Open-Meteo (e.g. `http://open-meteo:8080` in the Docker
    # network). When set it replaces the public API and the key is not sent.
    open_meteo_url: str | None = None
    # Required by MET Norway's terms: it goes into the User-Agent.
    met_contact: str | None = None
    daily_limit: int = 9000


@lru_cache
def get_weather_settings() -> WeatherSettings:
    return WeatherSettings()
