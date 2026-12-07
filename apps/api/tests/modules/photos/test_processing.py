"""Image checks and re-encoding: metadata is gone, the type comes from the content."""

import io
import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos import processing, service
from montaro_api.modules.photos.schema import PHOTOS
from PIL import Image

from .conftest import (
    Login,
    Queue,
    jpeg_with_gps,
    keys,
    make_image,
    process,
    trail,
    upload_photo,
    verified_user,
)

LIMITS: dict[str, Any] = {"max_bytes": 20 * 1024 * 1024, "max_pixels": 100_000_000}


def decode(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data))


def run(data: bytes, **limits: Any) -> processing.Processed:
    return processing.process(data, **{**LIMITS, **limits})


def test_the_source_really_has_gps_and_the_variants_do_not() -> None:
    source = jpeg_with_gps()
    exif = decode(source).getexif()
    assert exif.get_ifd(0x8825)[1] == "N"  # the test image does carry GPS
    assert exif[0x010F] == "SecretPhoneMaker"

    done = run(source)
    assert set(done.variants) == {"thumb_400", "medium_1024", "large_2048"}
    for name, data in done.variants.items():
        image = decode(data)
        assert image.format == "WEBP", name
        assert len(image.getexif()) == 0, name
        assert not {"exif", "icc_profile", "xmp"} & set(image.info), name
        for chunk in (b"EXIF", b"XMP ", b"ICCP"):
            assert chunk not in data, (name, chunk)
        assert b"SecretPhoneMaker" not in data
        assert b"Exif" not in data


def test_variants_have_the_requested_long_side_and_are_never_enlarged() -> None:
    done = run(make_image("JPEG", (3000, 1500)))
    assert [decode(done.variants[v]).size for v in ("thumb_400", "medium_1024", "large_2048")] == [
        (400, 200),
        (1024, 512),
        (2048, 1024),
    ]
    small = run(make_image("JPEG", (300, 200)))
    assert {decode(d).size for d in small.variants.values()} == {(300, 200)}
    tall = run(make_image("PNG", (500, 1500)))
    assert decode(tall.variants["thumb_400"]).size == (133, 400)


def test_exif_orientation_is_applied_before_the_metadata_is_dropped() -> None:
    done = run(jpeg_with_gps((200, 100), orientation=6))  # rotate 90°: becomes tall
    assert (done.width, done.height) == (100, 200)
    assert decode(done.variants["large_2048"]).size == (100, 200)


@pytest.mark.parametrize(
    ("fmt", "expected"),
    [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp"), ("HEIF", "image/heic")],
)
def test_all_four_formats_are_accepted(fmt: str, expected: str) -> None:
    data = make_image(fmt)
    assert processing.sniff(data) == expected
    assert decode(run(data).variants["thumb_400"]).size == (200, 100)


def test_transparency_is_kept() -> None:
    done = run(make_image("PNG", mode="RGBA"))
    image = decode(done.variants["thumb_400"])
    assert image.mode == "RGBA"
    assert image.getpixel((0, 0))[3] < 255  # type: ignore[index]


@pytest.mark.parametrize(
    ("data", "reason"),
    [
        (b"hello, this is not an image", "unsupported_media_type"),
        (b"", "unsupported_media_type"),
        (b"<svg xmlns='http://www.w3.org/2000/svg'/>", "unsupported_media_type"),
        (b"GIF89a" + b"\0" * 40, "unsupported_media_type"),
        (make_image("JPEG")[:40], "corrupt_image"),
        (b"\xff\xd8\xff" + b"garbage" * 20, "corrupt_image"),
    ],
)
def test_invalid_files_are_rejected_with_a_reason(data: bytes, reason: str) -> None:
    with pytest.raises(processing.RejectedError) as error:
        run(data)
    assert error.value.reason == reason


def test_size_and_pixel_limits() -> None:
    data = make_image("PNG", (100, 100))
    with pytest.raises(processing.RejectedError, match="file_too_large"):
        run(data, max_bytes=len(data) - 1)
    run(data, max_bytes=len(data))
    with pytest.raises(processing.RejectedError, match="image_too_large"):
        run(data, max_pixels=9_999)


async def test_a_png_renamed_to_jpg_is_treated_by_its_content(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, make_image("PNG"), content_type="image/jpeg")
    assert await process(db, photo_id) == "pending_review"
    assert len(keys(s3, f"photos/{photo_id}/")) == 3


async def test_a_text_file_renamed_to_jpg_is_rejected_and_not_kept(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, b"just some text, not a photo")
    assert await process(db, photo_id) == "rejected"
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    assert photo["status"] == "rejected"
    assert photo["rejected_reason"] == "unsupported_media_type"
    assert keys(s3) == []  # no original, no variants


async def test_the_original_is_deleted_after_processing_and_variants_are_webp(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, jpeg_with_gps())
    assert len(keys(s3, "uploads/")) == 1
    await process(db, photo_id)
    assert keys(s3, "uploads/") == []
    assert keys(s3) == [
        f"photos/{photo_id}/large_2048.webp",
        f"photos/{photo_id}/medium_1024.webp",
        f"photos/{photo_id}/thumb_400.webp",
    ]
    stored = s3.get_object(Bucket="montaro-media", Key=f"photos/{photo_id}/medium_1024.webp")
    assert stored["ContentType"] == "image/webp"
    assert len(decode(stored["Body"].read()).getexif()) == 0


async def test_new_authors_wait_for_review_and_trusted_authors_publish_at_once(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    author = await verified_user(db)
    await login_as(author)
    target = await trail(db)
    results = []
    for _ in range(3):
        photo_id = await upload_photo(client, s3, target, make_image())
        results.append(await process(db, photo_id))
        # a moderator approves the pending photo
        await db[PHOTOS].update_one({"_id": photo_id}, {"$set": {"status": "visible"}})
    assert results == ["pending_review", "pending_review", "pending_review"]
    fourth = await upload_photo(client, s3, target, make_image())
    assert await process(db, fourth) == "visible"
    other = await verified_user(db)
    await login_as(other)
    newcomer = await upload_photo(client, s3, target, make_image())
    assert await process(db, newcomer) == "pending_review"


async def test_pending_and_rejected_photos_do_not_count_towards_trust(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    for _ in range(3):  # three photos that stay pending
        await process(db, await upload_photo(client, s3, target, make_image()))
    last = await upload_photo(client, s3, target, make_image())
    assert await process(db, last) == "pending_review"


async def test_missing_upload_is_rejected_and_finished_photos_are_skipped(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    created = await client.post(
        "/api/v1/photos/uploads",
        json={
            "content_type": "image/jpeg",
            "size_bytes": 10,
            "target": {"type": "trail", "id": str(target["_id"])},
        },
    )
    done = await client.post(
        f"/api/v1/photos/uploads/{created.json()['upload_id']}/complete", json={}
    )
    photo_id = uuid.UUID(done.json()["photo_id"])  # nothing was ever PUT
    assert await process(db, photo_id) == "rejected"
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    assert photo["rejected_reason"] == "upload_missing"
    assert await process(db, photo_id) == "skipped"
    assert await service.process_photo(db, uuid.uuid4()) == "skipped"


async def test_oversized_original_is_rejected_by_its_real_size(
    client: AsyncClient,
    db: Database,
    login_as: Login,
    s3: Any,
    queue: Queue,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, make_image("PNG", (300, 300)))
    monkeypatch.setenv("MONTARO_PHOTOS_MAX_BYTES", "100")
    from montaro_api.modules.photos.settings import get_photo_settings

    get_photo_settings.cache_clear()
    assert await process(db, photo_id) == "rejected"
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    assert photo["rejected_reason"] == "file_too_large"
    assert keys(s3) == []
    assert m.now()  # keeps the models import used
