"""S3-compatible storage for pipeline artefacts (boto3)."""

from pathlib import Path
from typing import Any

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]

from montaro_pipelines.common.config import PipelineSettings, get_settings


class StorageNotConfiguredError(RuntimeError):
    pass


def make_client(settings: PipelineSettings | None = None) -> Any:
    s = settings or get_settings()
    if not (s.s3_endpoint and s.s3_access_key and s.s3_secret_key):
        raise StorageNotConfiguredError("S3_ENDPOINT, S3_ACCESS_KEY and S3_SECRET_KEY must be set")
    return boto3.client(
        "s3",
        endpoint_url=s.s3_endpoint,
        aws_access_key_id=s.s3_access_key,
        aws_secret_access_key=s.s3_secret_key,
        region_name=s.s3_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def list_keys(client: Any, bucket: str, prefix: str) -> list[str]:
    keys: list[str] = []
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        keys.extend(obj["Key"] for obj in page.get("Contents", []))
    return keys


def upload_file(
    client: Any, bucket: str, key: str, path: Path, metadata: dict[str, str] | None = None
) -> None:
    client.upload_file(str(path), bucket, key, ExtraArgs={"Metadata": metadata or {}})


def download_file(client: Any, bucket: str, key: str, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    client.download_file(bucket, key, str(path))


def read_text(client: Any, bucket: str, key: str) -> str:
    body: bytes = client.get_object(Bucket=bucket, Key=key)["Body"].read()
    return body.decode("utf-8")
