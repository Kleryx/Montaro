"""Export settings, read from `MONTARO_DATA_EXPORT_*` environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class DataExportSettings(BaseSettings):
    model_config = module_settings_config("data_export")

    retention_days: int = 7
    rate_limit_hours: int = 24


@lru_cache
def get_data_export_settings() -> DataExportSettings:
    return DataExportSettings()
