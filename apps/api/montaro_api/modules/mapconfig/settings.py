"""Settings of the mapconfig module (`MONTARO_MAPCONFIG_*`)."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class MapConfigSettings(BaseSettings):
    model_config = module_settings_config("mapconfig")

    # Public base URL of Martin, as browsers and the mobile app reach it.
    tiles_public_url: str = "http://localhost:3001"
    # Internal URL the API uses to read Martin's catalog; never sent to clients.
    martin_internal_url: str = "http://martin:3000"
    # Public URL of `weather/weather-index.json`, written by `montaro-pipelines tiles weather`;
    # the weather PMTiles sit next to it. Empty: no weather layers (the list of hours is empty).
    weather_index_url: str = ""


@lru_cache
def get_mapconfig_settings() -> MapConfigSettings:
    return MapConfigSettings()
