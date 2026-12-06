"""Pipeline settings from the environment."""

import os
from dataclasses import dataclass
from pathlib import Path

DEFAULT_MONGODB_URL = "mongodb://localhost:27017/montaro"


@dataclass(frozen=True)
class PipelineSettings:
    mongodb_url: str
    s3_endpoint: str | None
    s3_access_key: str | None
    s3_secret_key: str | None
    s3_region: str
    s3_bucket_data: str
    data_dir: Path


def get_settings() -> PipelineSettings:
    env = os.environ
    return PipelineSettings(
        mongodb_url=env.get("MONGODB_URL", DEFAULT_MONGODB_URL),
        s3_endpoint=env.get("S3_ENDPOINT") or None,
        s3_access_key=env.get("S3_ACCESS_KEY") or None,
        s3_secret_key=env.get("S3_SECRET_KEY") or None,
        s3_region=env.get("S3_REGION", "us-east-1"),
        s3_bucket_data=env.get("S3_BUCKET_DATA", "montaro-data"),
        data_dir=Path(env.get("DATA_DIR", "data")),
    )
