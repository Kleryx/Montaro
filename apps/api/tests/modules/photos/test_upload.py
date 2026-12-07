"""Upload creation, completion, listing and deletion."""

import uuid
from typing import Any

from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.photos.schema import PHOTO_UPLOADS, PHOTOS
from tests.factories import poi_factory, user_factory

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


def body(target: Any, **over: Any) -> dict[str, Any]:
    return {
        "content_type": "image/jpeg",
        "size_bytes": 1000,
        "target": {"type": "trail", "id": str(target["_id"])},
        **over,
    }


async def test_create_upload_returns_a_presigned_put_url(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    user = await verified_user(db)
    await login_as(user)
    target = await trail(db)
    response = await client.post("/api/v1/photos/uploads", json=body(target))
    assert response.status_code == 201
    data = response.json()
    upload = await db[PHOTO_UPLOADS].find_one({"_id": uuid.UUID(data["upload_id"])})
    assert upload is not None
    assert upload["user_id"] == user["_id"]
    assert upload["status"] == "pending"
    assert f"/uploads/{data['upload_id']}?" in data["upload_url"]
    assert (upload["expires_at"] - upload["created_at"]).total_seconds() == 900


async def test_requires_login_and_a_verified_email(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    target = await trail(db)
    assert (await client.post("/api/v1/photos/uploads", json=body(target))).status_code == 401
    await login_as(await user_factory(db))  # e-mail not verified
    response = await client.post("/api/v1/photos/uploads", json=body(target))
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "email_not_verified"
    done = await client.post(f"/api/v1/photos/uploads/{uuid.uuid4()}/complete", json={})
    assert done.status_code == 403


async def test_media_type_and_size_limits(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    gif = await client.post("/api/v1/photos/uploads", json=body(target, content_type="image/gif"))
    assert (gif.status_code, gif.json()["error"]["code"]) == (415, "unsupported_media_type")
    big = await client.post(
        "/api/v1/photos/uploads", json=body(target, size_bytes=20 * 1024 * 1024 + 1)
    )
    assert (big.status_code, big.json()["error"]["code"]) == (413, "file_too_large")
    exact = await client.post(
        "/api/v1/photos/uploads", json=body(target, size_bytes=20 * 1024 * 1024)
    )
    assert exact.status_code == 201
    zero = await client.post("/api/v1/photos/uploads", json=body(target, size_bytes=0))
    assert zero.status_code == 422
    for kind in ("image/png", "image/webp", "image/heic"):
        ok = await client.post("/api/v1/photos/uploads", json=body(target, content_type=kind))
        assert ok.status_code == 201


async def test_targets_are_checked(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    await login_as(await verified_user(db))
    poi = await poi_factory(db)
    ok = await client.post(
        "/api/v1/photos/uploads",
        json={**body(poi), "target": {"type": "poi", "id": str(poi["_id"])}},
    )
    assert ok.status_code == 201
    ghost = {"type": "trail", "id": str(uuid.uuid4())}
    missing = await client.post("/api/v1/photos/uploads", json={**body(poi), "target": ghost})
    assert (missing.status_code, missing.json()["error"]["code"]) == (422, "invalid_target")
    # A trail id is not a POI.
    wrong = await client.post(
        "/api/v1/photos/uploads",
        json={**body(poi), "target": {"type": "trail", "id": str(poi["_id"])}},
    )
    assert wrong.json()["error"]["code"] == "invalid_target"


async def test_optional_targets_need_their_collection(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    await login_as(await verified_user(db))
    some = {"_id": uuid.uuid4()}
    for kind in ("report", "hazard", "marking_report"):
        target = {"type": kind, "id": str(some["_id"])}
        response = await client.post(
            "/api/v1/photos/uploads", json={**body(some), "target": target}
        )
        assert response.json()["error"]["code"] == "invalid_target"
    # #47 gives `hazards` a validator; this test only needs the id to exist.
    await db["hazards"].insert_one({"_id": some["_id"]}, bypass_document_validation=True)
    target = {"type": "hazard", "id": str(some["_id"])}
    ok = await client.post("/api/v1/photos/uploads", json={**body(some), "target": target})
    assert ok.status_code == 201
    other = {"type": "hazard", "id": str(uuid.uuid4())}  # collection exists, document does not
    gone = await client.post("/api/v1/photos/uploads", json={**body(some), "target": other})
    assert gone.json()["error"]["code"] == "invalid_target"


async def test_daily_limit_of_30_gives_429(
    client: AsyncClient, db: Database, login_as: Login, s3: Any
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    for _ in range(30):
        assert (await client.post("/api/v1/photos/uploads", json=body(target))).status_code == 201
    blocked = await client.post("/api/v1/photos/uploads", json=body(target))
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert 0 < int(blocked.headers["Retry-After"]) <= 86400
    assert await db[PHOTO_UPLOADS].count_documents({}) == 30
    # Another user is not affected.
    await login_as(await verified_user(db))
    assert (await client.post("/api/v1/photos/uploads", json=body(target))).status_code == 201


async def test_complete_starts_a_job_and_keeps_only_what_the_user_sent(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    user = await verified_user(db)
    await login_as(user)
    target = await trail(db)
    photo_id = await upload_photo(
        client,
        s3,
        target,
        jpeg_with_gps(),
        complete={
            "caption": "Cabana",
            "alt_text": "Cabană în ceață",
            "location": {"lon": 25.5, "lat": 45.4},
            "taken_at": "2026-12-01T09:30:00Z",
        },
    )
    assert queue.jobs == [("process_photo", str(photo_id))]
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    assert photo["status"] == "processing"
    assert photo["author_id"] == user["_id"]
    assert photo["location"] == {"type": "Point", "coordinates": [25.5, 45.4]}
    assert (photo["caption"], photo["alt_text"]) == ("Cabana", "Cabană în ceață")
    assert photo["taken_at"].year == 2026


async def test_location_is_never_taken_from_the_file(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, jpeg_with_gps())  # GPS inside, none sent
    await process(db, photo_id)
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    assert photo is not None
    assert photo["location"] is None
    assert photo["status"] != "rejected"


async def test_complete_rejects_unknown_foreign_and_repeated_uploads(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    owner = await verified_user(db)
    await login_as(owner)
    target = await trail(db)
    created = await client.post("/api/v1/photos/uploads", json=body(target))
    upload_id = created.json()["upload_id"]

    await login_as(await verified_user(db))
    foreign = await client.post(f"/api/v1/photos/uploads/{upload_id}/complete", json={})
    assert (foreign.status_code, foreign.json()["error"]["code"]) == (422, "upload_not_found")

    await login_as(owner)
    unknown = await client.post(f"/api/v1/photos/uploads/{uuid.uuid4()}/complete", json={})
    assert unknown.json()["error"]["code"] == "upload_not_found"
    first = await client.post(f"/api/v1/photos/uploads/{upload_id}/complete", json={})
    assert first.status_code == 202
    again = await client.post(f"/api/v1/photos/uploads/{upload_id}/complete", json={})
    assert again.json()["error"]["code"] == "upload_not_found"
    assert await db[PHOTOS].count_documents({}) == 1
    assert len(queue.jobs) == 1


async def test_complete_validates_the_body(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    created = await client.post("/api/v1/photos/uploads", json=body(target))
    url = f"/api/v1/photos/uploads/{created.json()['upload_id']}/complete"
    for bad in [
        {"caption": "x" * 301},
        {"alt_text": "x" * 301},
        {"location": {"lon": 200, "lat": 0}},
        {"location": {"lon": 0, "lat": 91}},
        {"location": {"lon": 1}},
        {"unknown": 1},
    ]:
        assert (await client.post(url, json=bad)).status_code == 422
    assert (await client.post(url, json={"caption": "x" * 300})).status_code == 202


async def test_queue_failure_is_an_error_and_the_upload_can_be_retried(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    created = await client.post("/api/v1/photos/uploads", json=body(target))
    url = f"/api/v1/photos/uploads/{created.json()['upload_id']}/complete"
    queue.fail = True
    failed = await client.post(url, json={})
    assert (failed.status_code, failed.json()["error"]["code"]) == (502, "provider_unavailable")
    assert await db[PHOTOS].count_documents({}) == 0
    queue.fail = False
    assert (await client.post(url, json={})).status_code == 202


async def test_list_shows_visible_photos_and_the_viewers_own(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    author, other = await verified_user(db, display_name="Ana Pop"), await verified_user(db)
    target = await trail(db)
    await login_as(author)
    mine = await upload_photo(client, s3, target, make_image())
    await process(db, mine)  # first photo: pending_review
    await db[PHOTOS].update_one({"_id": mine}, {"$set": {"status": "visible"}})
    waiting = await upload_photo(client, s3, target, make_image())
    await process(db, waiting)
    processing_now = await upload_photo(client, s3, target, make_image())
    assert (
        await db[PHOTOS].find_one({"_id": waiting})  # type: ignore[index]
    )["status"] == "pending_review"

    params = {"target_type": "trail", "target_id": str(target["_id"])}
    as_author = (await client.get("/api/v1/photos", params=params)).json()
    statuses = {p["id"]: p["status"] for p in as_author["items"]}
    assert statuses == {
        str(mine): "visible",
        str(waiting): "pending_review",
        str(processing_now): "processing",
    }
    visible = next(p for p in as_author["items"] if p["id"] == str(mine))
    assert visible["author"] == {"id": str(author["_id"]), "display_name": "Ana Pop"}
    assert set(visible["urls"]) == {"thumb_400", "medium_1024", "large_2048"}
    assert visible["urls"]["thumb_400"].endswith(f"/photos/{mine}/thumb_400.webp")
    pending = next(p for p in as_author["items"] if p["id"] == str(waiting))
    assert pending["urls"] is not None
    still = next(p for p in as_author["items"] if p["id"] == str(processing_now))
    assert still["urls"] is None

    await login_as(other)
    others = (await client.get("/api/v1/photos", params=params)).json()
    assert [p["id"] for p in others["items"]] == [str(mine)]
    assert others["next_cursor"] is None


async def test_list_paginates_newest_first(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    ids = []
    for _ in range(5):
        ids.append(str(await upload_photo(client, s3, target, make_image())))
    await db[PHOTOS].update_many({}, {"$set": {"status": "visible"}})
    params: dict[str, Any] = {"target_type": "trail", "target_id": str(target["_id"]), "limit": 2}
    seen: list[str] = []
    for _ in range(3):
        page = (await client.get("/api/v1/photos", params=params)).json()
        seen += [p["id"] for p in page["items"]]
        if not page["next_cursor"]:
            break
        params["cursor"] = page["next_cursor"]
    assert seen == list(reversed(ids))
    bad = await client.get("/api/v1/photos", params={**params, "cursor": "nope"})
    assert bad.status_code == 422
    missing = await client.get("/api/v1/photos", params={"target_type": "trail"})
    assert missing.status_code == 422


async def test_delete_by_author_removes_the_objects(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, make_image())
    await process(db, photo_id)
    assert len(keys(s3, f"photos/{photo_id}/")) == 3
    response = await client.delete(f"/api/v1/photos/{photo_id}")
    assert response.status_code == 204
    assert keys(s3) == []
    assert await db[PHOTOS].count_documents({}) == 0
    assert (await client.delete(f"/api/v1/photos/{photo_id}")).status_code == 404


async def test_delete_by_others_needs_a_moderator(
    client: AsyncClient, db: Database, login_as: Login, s3: Any, queue: Queue
) -> None:
    await login_as(await verified_user(db))
    target = await trail(db)
    photo_id = await upload_photo(client, s3, target, make_image())
    await process(db, photo_id)

    await login_as(await verified_user(db))
    assert (await client.delete(f"/api/v1/photos/{photo_id}")).status_code == 403
    assert await db[PHOTOS].count_documents({}) == 1

    moderator = await verified_user(db)
    await login_as(moderator, roles=["moderator"])
    assert (await client.delete(f"/api/v1/photos/{photo_id}")).status_code == 204
    assert keys(s3) == []


async def test_delete_requires_login(client: AsyncClient, db: Database) -> None:
    assert (await client.delete(f"/api/v1/photos/{uuid.uuid4()}")).status_code == 401


def test_module_registers_a_moderation_handler_and_job() -> None:
    from montaro_api.core import registry

    assert "photo" in registry.collect_moderation_handlers()
    jobs, _ = registry.collect_jobs()
    assert "process_photo" in [j.__name__ for j in jobs]
