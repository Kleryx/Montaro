"""Routing settings, read from `MONTARO_ROUTING_*` environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class RoutingSettings(BaseSettings):
    model_config = module_settings_config("routing")

    # Base URL of the GraphHopper server (`MONTARO_ROUTING_GH_URL`). Empty = not configured.
    gh_url: str | None = None


@lru_cache
def get_routing_settings() -> RoutingSettings:
    return RoutingSettings()
