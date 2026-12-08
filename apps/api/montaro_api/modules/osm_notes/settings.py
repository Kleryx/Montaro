"""Settings of the osm_notes module (`MONTARO_OSM_NOTES_*`)."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class OsmNotesSettings(BaseSettings):
    model_config = module_settings_config("osm_notes")

    # `MONTARO_OSM_NOTES_ENABLED=false` turns the feature off: `503 provider_not_configured`.
    enabled: bool = True
    # The official OSM API. Point it at the OSM development server when trying this out locally:
    # a note sent to the real API is public.
    api_url: str = "https://api.openstreetmap.org"


@lru_cache
def get_osm_notes_settings() -> OsmNotesSettings:
    return OsmNotesSettings()
