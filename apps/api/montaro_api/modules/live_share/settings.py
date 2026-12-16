"""Live share settings, read from `MONTARO_LIVE_SHARE_*` environment variables.

`MONTARO_LIVE_SHARE_LINK_KEY` (at least 32 characters, random) derives each person's fixed
tracking link (#1289); only its hash is stored. Without it the fixed link answers
`503 provider_not_configured` and every share keeps its own link, as before. Changing the key
changes every fixed link.
"""

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config

MIN_KEY_LENGTH = 32


class LiveShareSettings(BaseSettings):
    model_config = module_settings_config("live_share")

    link_key: str | None = None


def get_live_share_settings() -> LiveShareSettings:
    return LiveShareSettings()
