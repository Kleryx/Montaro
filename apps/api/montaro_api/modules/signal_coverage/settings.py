"""Settings of the signal_coverage module (`MONTARO_SIGNAL_COVERAGE_*`)."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class SignalCoverageSettings(BaseSettings):
    model_config = module_settings_config("signal_coverage")

    # Secret used to pseudonymize the user in raw samples (HMAC-SHA256). Without it, submitting
    # samples answers `503 provider_not_configured`.
    user_hash_secret: str | None = None


@lru_cache
def get_signal_coverage_settings() -> SignalCoverageSettings:
    return SignalCoverageSettings()
