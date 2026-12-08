"""Settings of the activities module (`MONTARO_ACTIVITIES_*`)."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class ActivitiesSettings(BaseSettings):
    model_config = module_settings_config("activities")

    # The Copernicus DEM mosaic (GeoTIFF or VRT), e.g. data/dem/copernicus-ro.vrt.
    # Without it (or when it has no value for the whole track) the elevation comes from the GPS
    # and the activity says so: `elevation_source = "gps"`.
    dem_path: str | None = None


@lru_cache
def get_activities_settings() -> ActivitiesSettings:
    return ActivitiesSettings()
