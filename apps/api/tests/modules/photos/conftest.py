"""Helpers for the photo tests: image builders, a recording job queue and an upload flow."""

import io
import uuid
from collections.abc import Awaitable, Callable, Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser
from montaro_api.modules.photos import service
from montaro_api.modules.photos.queue import get_enqueue
from montaro_api.modules.photos.settings import get_photo_settings
from montaro_api.modules.trust import service as trust_service
from PIL import Image
from tests.factories import trail_factory, user_factory

Login = Callable[..., Awaitable[CurrentUser]]


@pytest.fixture(autouse=True)
def regular_users(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests cover the module's own limits: users here are `regular`, not new accounts
    (#119). The limits for new accounts are tested in `tests/modules/trust`."""

    async def regular(*_: object, **__: object) -> str:
        return "regular"

    monkeypatch.setattr(trust_service, "user_level", regular)


class Queue:
    def __init__(self) -> None:
        self.jobs: list[tuple[str, str]] = []
        self.fail = False

    async def __call__(self, function: str, *args: str) -> None:
        if self.fail:
            raise ConnectionError("redis is down")
        self.jobs.append((function, *args))  # type: ignore[arg-type]


@pytest.fixture
def queue(app: FastAPI) -> Queue:
    recorded = Queue()
    app.dependency_overrides[get_enqueue] = lambda: recorded
    return recorded


@pytest.fixture(autouse=True)
def fresh_settings() -> Iterator[None]:
    get_photo_settings.cache_clear()
    yield
    get_photo_settings.cache_clear()


def make_image(
    fmt: str = "JPEG", size: tuple[int, int] = (200, 100), mode: str = "RGB", **save: Any
) -> bytes:
    color = (200, 30, 30, 128) if mode == "RGBA" else (200, 30, 30)
    out = io.BytesIO()
    Image.new(mode, size, color).save(out, fmt, **save)
    return out.getvalue()


def jpeg_with_gps(size: tuple[int, int] = (200, 100), orientation: int = 1) -> bytes:
    exif = Image.Exif()
    exif[0x010F] = "SecretPhoneMaker"  # Make
    exif[0x0112] = orientation
    gps = exif.get_ifd(0x8825)
    gps[1], gps[2] = "N", (45.0, 24.0, 30.0)
    gps[3], gps[4] = "E", (25.0, 27.0, 10.0)
    return make_image("JPEG", size, exif=exif, icc_profile=b"x" * 64)


async def verified_user(db: Database, **overrides: Any) -> Document:
    return await user_factory(db, email_verified_at=m.now(), **overrides)


async def trail(db: Database) -> Document:
    return await trail_factory(db)


async def upload_photo(
    client: AsyncClient,
    s3: Any,
    target: Document,
    data: bytes,
    *,
    content_type: str = "image/jpeg",
    target_type: str = "trail",
    complete: dict[str, Any] | None = None,
) -> uuid.UUID:
    """Create an upload, put the bytes in the bucket and complete it; returns the photo id."""
    created = await client.post(
        "/api/v1/photos/uploads",
        json={
            "content_type": content_type,
            "size_bytes": max(len(data), 1),
            "target": {"type": target_type, "id": str(target["_id"])},
        },
    )
    assert created.status_code == 201, created.text
    upload_id = created.json()["upload_id"]
    s3.put_object(Bucket="montaro-media", Key=f"uploads/{upload_id}", Body=data)
    done = await client.post(f"/api/v1/photos/uploads/{upload_id}/complete", json=complete or {})
    assert done.status_code == 202, done.text
    return uuid.UUID(done.json()["photo_id"])


async def process(db: Database, photo_id: uuid.UUID) -> str:
    return await service.process_photo(db, photo_id)


def keys(s3: Any, prefix: str = "") -> list[str]:
    listing = s3.list_objects_v2(Bucket="montaro-media", Prefix=prefix)
    return sorted(o["Key"] for o in listing.get("Contents", []))
