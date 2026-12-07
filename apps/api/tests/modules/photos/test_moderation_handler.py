"""The `photo` moderation handler, personal data export and account deletion."""

import uuid
from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos import delete, export, moderation
from montaro_api.modules.photos.schema import PHOTO_UPLOADS, PHOTOS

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

handler = moderation.HANDLERS["photo"]


async def pending_photo(
    client: AsyncClient, db: Database, s3: Any, target: Any, **complete: Any
) -> uuid.UUID:
    photo_id = await upload_photo(client, s3, target, make_image(), complete=complete)
    assert await process(db, photo_id) == "pending_review"
    return photo_id


async def status(db: Database, photo_id: uuid.UUID) -> str:
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    return str(photo["status"])


async def test_handler_is_registered_for_photos() -> None:
    assert set(moderation.HANDLERS) == {"photo"}


async def test_preview_shows_the_text_the_image_and_the_author(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    author = await verified_user(db, display_name="Ana Pop")
    await login_as(author)
    target = await trail(db)
    photo_id = await pending_photo(client, db, s3, target, caption="Pârtia de vară")
    preview = await handler.preview(db, photo_id)
    assert preview is not None
    assert preview["text"] == "Pârtia de vară"
    assert preview["image_url"].endswith(f"/photos/{photo_id}/medium_1024.webp")
    assert preview["author"] == {"id": author["_id"], "display_name": "Ana Pop"}
    assert await handler.preview(db, uuid.uuid4()) is None


async def test_list_pending_returns_only_waiting_photos_oldest_first(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    first = await pending_photo(client, db, s3, target)
    second = await pending_photo(client, db, s3, target)
    still_processing = await upload_photo(client, s3, target, make_image())
    await db[PHOTOS].update_one(
        {"_id": first}, {"$set": {"created_at": m.now() - timedelta(hours=1)}}
    )
    listed = await handler.list_pending(db)
    assert [p["id"] for p in listed] == [first, second]
    assert still_processing not in [p["id"] for p in listed]
    assert (await handler.list_pending(db, limit=1))[0]["id"] == first
    await handler.unhide(db, first)
    assert [p["id"] for p in await handler.list_pending(db)] == [second]


async def test_approve_hide_and_restore(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await pending_photo(client, db, s3, target)
    await handler.unhide(db, photo_id)  # approve
    assert await status(db, photo_id) == "visible"
    await handler.hide(db, photo_id)
    assert await status(db, photo_id) == "rejected"
    stored = await db[PHOTOS].find_one({"_id": photo_id})
    assert stored is not None
    assert stored["rejected_reason"] == "hidden_by_moderator"
    await handler.unhide(db, photo_id)
    assert await status(db, photo_id) == "visible"
    restored = await db[PHOTOS].find_one({"_id": photo_id})
    assert restored is not None
    assert restored["rejected_reason"] is None


async def test_a_file_rejected_for_its_content_cannot_be_unhidden(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, b"not an image")
    await process(db, photo_id)
    await handler.unhide(db, photo_id)
    assert await status(db, photo_id) == "rejected"


async def test_handler_delete_removes_the_objects_and_the_record(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await pending_photo(client, db, s3, target)
    await handler.delete(db, photo_id)
    assert keys(s3) == []
    assert await db[PHOTOS].count_documents({}) == 0
    await handler.delete(db, photo_id)  # idempotent


async def test_export_lists_the_users_photos_with_the_2048_key(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    author = await verified_user(db)
    await login_as(author)
    target = await trail(db)
    done = await pending_photo(
        client, db, s3, target, caption="Vedere", location={"lon": 25.5, "lat": 45.4}
    )
    bad = await upload_photo(client, s3, target, b"text")
    await process(db, bad)
    await login_as(await verified_user(db))
    await pending_photo(client, db, s3, target)

    data = await export.export_user_data(db, author["_id"])
    by_id = {p["id"]: p for p in data["photos"]}
    assert set(by_id) == {str(done), str(bad)}
    assert by_id[str(done)]["large_2048_key"] == f"photos/{done}/large_2048.webp"
    assert by_id[str(done)]["location"] == [25.5, 45.4]
    assert by_id[str(done)]["caption"] == "Vedere"
    assert by_id[str(bad)]["large_2048_key"] is None
    assert by_id[str(bad)]["status"] == "rejected"


async def test_account_deletion_removes_photos_objects_and_uploads(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    author = await verified_user(db)
    await login_as(author)
    target = await trail(db)
    await pending_photo(client, db, s3, target)
    await upload_photo(client, s3, target, jpeg_with_gps())  # original still in the bucket
    await client.post(  # an upload that was never completed
        "/api/v1/photos/uploads",
        json={
            "content_type": "image/png",
            "size_bytes": 5,
            "target": {"type": "trail", "id": str(target["_id"])},
        },
    )
    other = await verified_user(db)
    await login_as(other)
    kept = await pending_photo(client, db, s3, target)

    await delete.delete_user_data(db, author["_id"])
    assert await db[PHOTOS].count_documents({"author_id": author["_id"]}) == 0
    assert await db[PHOTO_UPLOADS].count_documents({"user_id": author["_id"]}) == 0
    assert keys(s3) == [
        f"photos/{kept}/large_2048.webp",
        f"photos/{kept}/medium_1024.webp",
        f"photos/{kept}/thumb_400.webp",
    ]
    assert await db[PHOTOS].count_documents({"author_id": other["_id"]}) == 1
