"""Weather warnings settings, read from `MONTARO_WEATHER_WARNINGS_*` environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class WeatherWarningsSettings(BaseSettings):
    model_config = module_settings_config("weather_warnings")

    # CAP/Atom feed of the official warnings (MeteoAlarm, Romania). Without it the job does not
    # run and the endpoint answers `503 provider_not_configured`.
    feed_url: str | None = None


@lru_cache
def get_weather_warnings_settings() -> WeatherWarningsSettings:
    return WeatherWarningsSettings()
