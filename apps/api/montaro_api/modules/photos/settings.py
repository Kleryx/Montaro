"""Photo settings, read from `MONTARO_PHOTOS_*` environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class PhotoSettings(BaseSettings):
    model_config = module_settings_config("photos")

    # Public base URL of the media bucket; `photos/<id>/<variant>.webp` is served from here.
    public_url: str = "http://localhost:9000/montaro-media"
    daily_limit: int = 30
    max_bytes: int = 20 * 1024 * 1024
    # Refuse images with more pixels than this before decoding them (decompression bombs).
    max_pixels: int = 100_000_000
    visible_after: int = 3  # visible photos an author needs to skip the review


@lru_cache
def get_photo_settings() -> PhotoSettings:
    return PhotoSettings()
