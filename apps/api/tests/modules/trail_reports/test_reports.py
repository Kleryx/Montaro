"""Trail reports: validation, freshness, order, rate limit, moderation, export and delete."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.trail_reports import service
from montaro_api.modules.trail_reports.delete import delete_user_data
from montaro_api.modules.trail_reports.export import export_user_data
from montaro_api.modules.trail_reports.moderation import HANDLERS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS

LoginAs = Any


def url(trail: Document) -> str:
    return f"/api/v1/trails/{trail['slug']}/reports"


def body(days_ago: int = 1, **overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "hiked_on": (service.today() - timedelta(days=days_ago)).isoformat(),
        "conditions": ["snow"],
        "text": "Zăpadă de la cabană în sus.",
    }
    return {**base, **overrides}


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    user = await user_factory(db, email_verified_at=datetime.now(UTC), **fields)
    await login_as(user)
    return user


async def post(client: AsyncClient, trail: Document, **overrides: Any) -> dict[str, Any]:
    response = await client.post(url(trail), json=body(**overrides))
    assert response.status_code == 201, response.text
    out: dict[str, Any] = response.json()
    return out


def error(response: Any) -> tuple[int, str]:
    return response.status_code, str(response.json()["error"]["code"])


async def insert_report(db: Database, trail: Document, author: Document, hiked_on: date) -> None:
    await db[TRAIL_REPORTS].insert_one(
        {
            "_id": uuid.uuid4(),
            "trail_id": trail["_id"],
            "author_id": author["_id"],
            "hiked_on": datetime(hiked_on.year, hiked_on.month, hiked_on.day, tzinfo=UTC),
            "conditions": ["mud"],
            "text": None,
            "status": "visible",
            "created_at": datetime.now(UTC),
        }
    )


async def insert_photo(db: Database, report_id: str, status: str) -> uuid.UUID:
    now = datetime.now(UTC)
    photo_id = uuid.uuid4()
    await db[PHOTOS].insert_one(
        {
            "_id": photo_id,
            "author_id": uuid.uuid4(),
            "upload_id": uuid.uuid4(),
            "target_type": "report",
            "target_id": uuid.UUID(report_id),
            "status": status,
            "rejected_reason": None,
            "caption": None,
            "alt_text": None,
            "location": None,
            "taken_at": None,
            "created_at": now,
            "updated_at": now,
        }
    )
    return photo_id


async def test_create_returns_the_report(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    user = await as_user(db, login_as, display_name="Ana Pop")
    created = await post(client, trail, conditions=["snow", "ice"])
    assert set(created) == {
        "id", "author", "hiked_on", "conditions", "text", "photos_count", "freshness", "created_at",
    }  # fmt: skip
    assert created["author"] == {"id": str(user["_id"]), "display_name": "Ana Pop"}
    assert created["hiked_on"] == body()["hiked_on"]
    assert created["conditions"] == ["snow", "ice"]
    assert created["text"] == "Zăpadă de la cabană în sus."
    assert created["photos_count"] == 0
    assert created["freshness"] == "recent"


async def test_text_is_optional_and_missing_text_is_null(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    await as_user(db, login_as)
    assert (await post(client, trail, text=None))["text"] is None
    assert (await post(client, trail, text="   "))["text"] is None
    payload = body()
    del payload["text"]
    response = await client.post(url(trail), json=payload)
    assert response.status_code == 201
    assert response.json()["text"] is None


async def test_requires_session_and_verified_email(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    assert error(await client.post(url(trail), json=body())) == (401, "unauthorized")
    await login_as(await user_factory(db))
    assert error(await client.post(url(trail), json=body())) == (403, "email_not_verified")
    assert await db[TRAIL_REPORTS].count_documents({}) == 0


async def test_hiked_on_window(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    await as_user(db, login_as)
    future = await client.post(url(trail), json=body(days_ago=-1))
    assert error(future) == (422, "validation_error")
    assert future.json()["error"]["details"]["fields"] == [
        {"field": "hiked_on", "issue": "in_future"}
    ]
    too_old = await client.post(url(trail), json=body(days_ago=31))
    assert error(too_old) == (422, "validation_error")
    assert too_old.json()["error"]["details"]["fields"] == [
        {"field": "hiked_on", "issue": "too_old"}
    ]
    assert (await client.post(url(trail), json=body(days_ago=0))).status_code == 201
    assert (await client.post(url(trail), json=body(days_ago=30))).status_code == 201
    bad = await client.post(url(trail), json=body(hiked_on="31-12-2026"))
    assert error(bad) == (422, "validation_error")


@pytest.mark.parametrize(
    "conditions",
    [
        [],
        ["dragon"],
        ["snow", "snow"],
        ["good", "snow", "ice", "mud", "fallen_trees", "damaged_marking", "rockfall"],
        "snow",
    ],
)
async def test_conditions_are_validated(
    client: AsyncClient, db: Database, login_as: LoginAs, conditions: Any
) -> None:
    trail = await trail_factory(db)
    await as_user(db, login_as)
    response = await client.post(url(trail), json=body(conditions=conditions))
    assert error(response) == (422, "validation_error")
    assert await db[TRAIL_REPORTS].count_documents({}) == 0


async def test_every_condition_is_accepted(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    allowed = [
        "good", "snow", "ice", "mud", "fallen_trees", "damaged_marking", "water_source_dry",
        "water_source_ok", "high_water", "rockfall", "closed",
    ]  # fmt: skip
    for i in range(0, len(allowed), 6):
        await as_user(db, login_as)  # a new author each time, to stay under the daily limit
        chunk = allowed[i : i + 6]
        assert (await post(client, trail, conditions=chunk))["conditions"] == chunk


async def test_text_length(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    await as_user(db, login_as)
    assert error(await client.post(url(trail), json=body(text="x" * 1001))) == (
        422,
        "validation_error",
    )
    assert (await client.post(url(trail), json=body(text="x" * 1000))).status_code == 201


async def test_unknown_hidden_and_retired_trails(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    missing = {"slug": "nu-exista"}
    assert error(await client.post(url(missing), json=body())) == (404, "not_found")
    assert error(await client.get(url(missing))) == (404, "not_found")
    hidden = await trail_factory(db, status="hidden")
    assert error(await client.get(url(hidden))) == (404, "not_found")
    retired = await trail_factory(db, status="retired")
    assert error(await client.post(url(retired), json=body())) == (410, "trail_retired")


async def test_five_reports_a_day(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    user = await as_user(db, login_as)
    for _ in range(5):
        await post(client, trail)
    response = await client.post(url(trail), json=body())
    assert error(response) == (429, "rate_limited")
    assert int(response.headers["Retry-After"]) > 0
    assert await db[TRAIL_REPORTS].count_documents({}) == 5
    # Reports older than a day no longer count.
    await db[TRAIL_REPORTS].update_many(
        {"author_id": user["_id"]},
        {"$set": {"created_at": datetime.now(UTC) - timedelta(days=1, minutes=1)}},
    )
    assert (await client.post(url(trail), json=body())).status_code == 201


@pytest.mark.parametrize(
    ("days", "expected"),
    [(0, "recent"), (7, "recent"), (8, "older"), (30, "older"), (31, "old"), (400, "old")],
)
def test_freshness_limits(days: int, expected: str) -> None:
    on = date(2026, 12, 7)
    assert service.freshness(on - timedelta(days=days), on) == expected


async def test_freshness_in_the_list(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    author = await as_user(db, login_as)
    today = service.today()
    for days in (7, 8, 30, 31):
        await insert_report(db, trail, author, today - timedelta(days=days))
    items = (await client.get(url(trail))).json()["items"]
    assert [i["freshness"] for i in items] == ["recent", "older", "older", "old"]


async def test_list_is_ordered_by_hiked_on_and_paginated(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    other = await trail_factory(db)
    await as_user(db, login_as)
    for days in (3, 10, 0, 25):
        await post(client, trail, days_ago=days)
    await as_user(db, login_as)
    await post(client, trail, days_ago=3)
    await post(client, other, days_ago=1)

    everything = (await client.get(url(trail))).json()
    hiked = [i["hiked_on"] for i in everything["items"]]
    assert hiked == sorted(hiked, reverse=True)
    assert len(hiked) == 5
    assert everything["next_cursor"] is None

    seen: list[str] = []
    cursor = None
    while True:
        params: dict[str, Any] = {"limit": 2}
        if cursor:
            params["cursor"] = cursor
        page = (await client.get(url(trail), params=params)).json()
        seen += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == [i["id"] for i in everything["items"]]
    assert error(await client.get(url(trail), params={"cursor": "nu-e-cursor"})) == (
        422,
        "validation_error",
    )


async def test_photos_count_counts_only_visible_photos(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    await as_user(db, login_as)
    created = await post(client, trail)
    for status in ("visible", "visible", "pending_review", "rejected", "processing"):
        await insert_photo(db, created["id"], status)
    items = (await client.get(url(trail))).json()["items"]
    assert items[0]["photos_count"] == 2


async def test_moderation_handler(
    client: AsyncClient, db: Database, login_as: LoginAs, s3: Any
) -> None:
    trail = await trail_factory(db)
    user = await as_user(db, login_as, display_name="Ana Pop")
    created = await post(client, trail, conditions=["snow", "ice"])
    target = uuid.UUID(created["id"])
    handler = HANDLERS["report"]
    assert await handler.preview(db, target) == {
        "text": "snow, ice: Zăpadă de la cabană în sus.",
        "image_url": None,
        "author": {"id": user["_id"], "display_name": "Ana Pop"},
    }
    await handler.hide(db, target)
    assert (await client.get(url(trail))).json()["items"] == []
    await handler.unhide(db, target)
    assert [i["id"] for i in (await client.get(url(trail))).json()["items"]] == [created["id"]]

    await insert_photo(db, created["id"], "visible")
    await handler.delete(db, target)
    assert await db[TRAIL_REPORTS].count_documents({}) == 0
    assert await db[PHOTOS].count_documents({}) == 0
    assert await handler.preview(db, target) is None


async def test_export_and_delete(
    client: AsyncClient, db: Database, login_as: LoginAs, s3: Any
) -> None:
    trail = await trail_factory(db)
    author = await as_user(db, login_as)
    mine = await post(client, trail, days_ago=2)
    await insert_photo(db, mine["id"], "visible")
    await as_user(db, login_as)
    theirs = await post(client, trail)

    exported = await export_user_data(db, author["_id"])
    assert exported == {
        "trail_reports": [
            {
                "id": mine["id"],
                "trail_id": str(trail["_id"]),
                "trail_slug": trail["slug"],
                "hiked_on": mine["hiked_on"],
                "conditions": ["snow"],
                "text": "Zăpadă de la cabană în sus.",
                "status": "visible",
                "created_at": exported["trail_reports"][0]["created_at"],
            }
        ]
    }
    exported_at = exported["trail_reports"][0]["created_at"]
    assert exported_at.endswith("Z")
    assert datetime.fromisoformat(exported_at) == datetime.fromisoformat(mine["created_at"])

    await delete_user_data(db, author["_id"])
    left = [str(r["_id"]) async for r in db[TRAIL_REPORTS].find({})]
    assert left == [theirs["id"]]
    assert await db[PHOTOS].count_documents({}) == 0
