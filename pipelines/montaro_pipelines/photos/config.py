"""Settings of the photo import, read from the environment. Keys never go in the repo."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class ImportSettings:
    flickr_api_key: str | None
    mapillary_token: str | None
    openverse_client_id: str | None
    openverse_client_secret: str | None
    bucket_media: str


def get_import_settings() -> ImportSettings:
    env = os.environ
    return ImportSettings(
        flickr_api_key=env.get("FLICKR_API_KEY") or None,
        mapillary_token=env.get("MAPILLARY_ACCESS_TOKEN") or None,
        openverse_client_id=env.get("OPENVERSE_CLIENT_ID") or None,
        openverse_client_secret=env.get("OPENVERSE_CLIENT_SECRET") or None,
        bucket_media=env.get("S3_BUCKET_MEDIA", "montaro-media"),
    )
