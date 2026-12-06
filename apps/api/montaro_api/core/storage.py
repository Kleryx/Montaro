"""S3-compatible object storage (boto3, run in a thread)."""

import asyncio
from typing import Any, Literal

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]
from botocore.exceptions import BotoCoreError, ClientError  # type: ignore[import-untyped]

from montaro_api.core.config import get_settings
from montaro_api.core.errors import AppError

BucketKind = Literal["data", "media", "tiles", "exports"]


def make_client() -> Any:
    settings = get_settings()
    if not (settings.s3_endpoint and settings.s3_access_key and settings.s3_secret_key):
        raise AppError("provider_not_configured", 503, "Object storage is not configured.")
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name=settings.s3_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


class Storage:
    def __init__(self, bucket: str, client: Any | None = None) -> None:
        self.bucket = bucket
        self._client = client

    @property
    def client(self) -> Any:
        if self._client is None:
            self._client = make_client()
        return self._client

    async def _call(self, method: str, **kwargs: Any) -> Any:
        try:
            return await asyncio.to_thread(getattr(self.client, method), **kwargs)
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in ("NoSuchKey", "404"):
                raise AppError("not_found", 404, "Object not found.") from exc
            raise AppError("provider_unavailable", 502, "Object storage error.") from exc
        except BotoCoreError as exc:
            raise AppError("provider_unavailable", 502, "Object storage unavailable.") from exc

    async def put(
        self, key: str, data: bytes, content_type: str = "application/octet-stream"
    ) -> None:
        await self._call(
            "put_object", Bucket=self.bucket, Key=key, Body=data, ContentType=content_type
        )

    async def get(self, key: str) -> bytes:
        response = await self._call("get_object", Bucket=self.bucket, Key=key)
        body: bytes = await asyncio.to_thread(response["Body"].read)
        return body

    async def delete(self, key: str) -> None:
        await self._call("delete_object", Bucket=self.bucket, Key=key)

    async def presign_get(self, key: str, expires_s: int = 900) -> str:
        url: str = await self._call(
            "generate_presigned_url",
            ClientMethod="get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_s,
        )
        return url

    async def presign_put(self, key: str, content_type: str, expires_s: int = 900) -> str:
        url: str = await self._call(
            "generate_presigned_url",
            ClientMethod="put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=expires_s,
        )
        return url


def storage(kind: BucketKind) -> Storage:
    settings = get_settings()
    bucket = {
        "data": settings.s3_bucket_data,
        "media": settings.s3_bucket_media,
        "tiles": settings.s3_bucket_tiles,
        "exports": settings.s3_bucket_exports,
    }[kind]
    return Storage(bucket)
