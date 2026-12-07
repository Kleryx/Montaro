"""Settings of the data_deletion module. `MONTARO_OPS_EMAIL` receives repeated job failures."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class DeletionSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="MONTARO_", env_file=".env", extra="ignore")

    # Optional: without it, the third failure is only logged (as an error).
    ops_email: str | None = None


@lru_cache
def get_deletion_settings() -> DeletionSettings:
    return DeletionSettings()
