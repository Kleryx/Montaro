"""Application settings read from the environment (and `.env` in development)."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    montaro_env: Literal["development", "test", "production"] = "development"
    montaro_git_sha: str | None = None
    # The database name is the path of the URL (ADR 0002).
    mongodb_url: str = "mongodb://localhost:27017/montaro"
    mongodb_url_test: str = "mongodb://localhost:27017/montaro_test"
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str | None = None
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    s3_region: str = "us-east-1"
    s3_bucket_data: str = "montaro-data"
    s3_bucket_media: str = "montaro-media"
    s3_bucket_tiles: str = "montaro-tiles"
    s3_bucket_exports: str = "montaro-exports"

    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_start_tls: bool = False
    mail_from: str = "no-reply@montaro.local"

    web_url: str = "http://localhost:3000"
    montaro_cors_origins: str = "http://localhost:3000"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.montaro_cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


def module_settings_config(module: str) -> SettingsConfigDict:
    """Config for a module's `settings.py`: environment variables prefixed `MONTARO_<MODULE>_`."""
    return SettingsConfigDict(
        env_prefix=f"MONTARO_{module.upper()}_", env_file=".env", extra="ignore"
    )
