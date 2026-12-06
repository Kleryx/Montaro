"""Application settings read from the environment (and `.env` in development)."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    montaro_env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+asyncpg://montaro:montaro@localhost:5432/montaro"
    database_url_test: str = "postgresql+asyncpg://montaro:montaro@localhost:5432/montaro_test"


@lru_cache
def get_settings() -> Settings:
    return Settings()
