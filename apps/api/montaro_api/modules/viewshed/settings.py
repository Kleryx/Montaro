"""Settings of the viewshed module (`MONTARO_VIEWSHED_*`)."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class ViewshedSettings(BaseSettings):
    model_config = module_settings_config("viewshed")

    # The Copernicus DEM mosaic (GeoTIFF or VRT), e.g. data/dem/copernicus-ro.vrt.
    # Without it the endpoint answers `503 provider_not_configured`.
    dem_path: str | None = None


@lru_cache
def get_viewshed_settings() -> ViewshedSettings:
    return ViewshedSettings()
