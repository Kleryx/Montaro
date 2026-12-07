"""PUT/DELETE/GET /api/v1/trails/{slug}/reviews and POST /api/v1/reviews/{id}/helpful: upsert,
summary, visibility of hidden reviews, validation, limits, helpful marks, export and delete."""

import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.reviews.delete import delete_user_data
from montaro_api.modules.reviews.export import export_user_data
from montaro_api.modules.reviews.schema import REVIEW_HELPFUL, REVIEWS
from montaro_api.modules.reviews.service import DAILY_LIMIT, today
from tests.factories import trail_factory, user_factory

from .conftest import LoginAs, as_user, body, review_row, url, verified_user, write

pytestmark = pytest.mark.usefixtures("db")


def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def test_put_creates_then_updates_the_same_review(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as, display_name="Ana Pop")
    trail = await trail_factory(db)
    created = await write(client, trail["slug"], rating=3, text="  Frumos.  ")
    assert set(created) == {
        "id", "author", "rating", "text", "hiked_on", "helpful_count", "created_at", "updated_at",
    }  # fmt: skip
    assert created["author"] == {"id": str(user["_id"]), "display_name": "Ana Pop"}
    assert (created["rating"], created["text"], created["helpful_count"]) == (3, "Frumos.", 0)

    updated = await write(
        client, trail["slug"], rating=5, text="Și mai frumos.", hiked_on="2026-06-01"
    )
    assert updated["id"] == created["id"]
    assert (updated["rating"], updated["text"], updated["hiked_on"]) == (
        5,
        "Și mai frumos.",
        "2026-06-01",
    )
    assert updated["created_at"] == created["created_at"]
    assert datetime.fromisoformat(updated["updated_at"]) >= datetime.fromisoformat(
        created["updated_at"]
    )
    assert await db[REVIEWS].count_documents({"user_id": user["_id"]}) == 1


async def test_delete_removes_the_review_and_is_idempotent(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    trail = await trail_factory(db)
    await write(client, trail["slug"])
    first = await client.delete(f"{url(trail['slug'])}/me")
    second = await client.delete(f"{url(trail['slug'])}/me")
    assert (first.status_code, second.status_code) == (204, 204)
    assert await db[REVIEWS].count_documents({"user_id": user["_id"]}) == 0


async def test_summary_and_distribution_ignore_hidden_reviews(
    client: AsyncClient, db: Database
) -> None:
    trail = await trail_factory(db)
    for rating in (5, 5, 4, 2):
        await review_row(db, trail, await user_factory(db), rating)
    await review_row(db, trail, await user_factory(db), 1, status="hidden")
    await review_row(db, await trail_factory(db), await user_factory(db), 1)  # other trail

    page = (await client.get(url(trail["slug"]))).json()
    assert page["summary"] == {
        "count": 4,
        "average": 4.0,
        "distribution": {"1": 0, "2": 1, "3": 0, "4": 1, "5": 2},
    }
    assert len(page["items"]) == 4
    assert all(i["rating"] != 1 for i in page["items"])


async def test_summary_without_reviews_has_null_average(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    page = (await client.get(url(trail["slug"]))).json()
    assert page == {
        "items": [],
        "next_cursor": None,
        "summary": {
            "count": 0,
            "average": None,
            "distribution": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0},
        },
    }


async def test_average_is_rounded_to_one_decimal(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    for rating in (5, 4, 4):
        await review_row(db, trail, await user_factory(db), rating)
    assert (await client.get(url(trail["slug"]))).json()["summary"]["average"] == 4.3


async def test_hidden_review_is_listed_only_to_its_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    author = await verified_user(db)
    hidden = await review_row(db, trail, author, 2, status="hidden")
    assert (await client.get(url(trail["slug"]))).json()["items"] == []
    await login_as(await verified_user(db))
    assert (await client.get(url(trail["slug"]))).json()["items"] == []
    await login_as(author)
    page = (await client.get(url(trail["slug"]))).json()
    assert [i["id"] for i in page["items"]] == [str(hidden["_id"])]
    assert page["summary"]["count"] == 0


async def test_update_keeps_a_hidden_review_hidden(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    author = await as_user(db, login_as)
    trail = await trail_factory(db)
    hidden = await review_row(db, trail, author, 2, status="hidden")
    await write(client, trail["slug"], rating=5)
    stored = await db[REVIEWS].find_one({"_id": hidden["_id"]})
    assert stored is not None
    assert (stored["status"], stored["rating"]) == ("hidden", 5)


async def test_sort_and_cursor_pagination(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    rows = [
        await review_row(
            db, trail, await user_factory(db), 4, minutes_ago=i, helpful_count=[1, 7, 0, 3, 5][i]
        )
        for i in range(5)
    ]

    async def walk(sort: str) -> list[str]:
        seen: list[str] = []
        cursor: str | None = None
        while True:
            params: dict[str, Any] = {"limit": 2, "sort": sort}
            if cursor:
                params["cursor"] = cursor
            page = (await client.get(url(trail["slug"]), params=params)).json()
            seen += [i["id"] for i in page["items"]]
            cursor = page["next_cursor"]
            if cursor is None:
                return seen

    assert await walk("recent") == [str(r["_id"]) for r in rows]
    by_helpful = sorted(rows, key=lambda r: -r["helpful_count"])
    assert await walk("helpful") == [str(r["_id"]) for r in by_helpful]


async def test_invalid_list_parameters(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    for params in ({"sort": "rating"}, {"cursor": "nu-e-cursor"}, {"limit": 101}):
        response = await client.get(url(trail["slug"]), params=params)
        assert (response.status_code, code(response)) == (422, "validation_error"), params


async def test_unknown_trail_is_404(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    assert (await client.get(url("nu-exista"))).status_code == 404
    await as_user(db, login_as)
    assert (await client.put(f"{url('nu-exista')}/me", json=body())).status_code == 404


async def test_hiked_on_in_the_future_is_422(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(db)
    tomorrow = (today() + timedelta(days=1)).isoformat()
    response = await client.put(f"{url(trail['slug'])}/me", json=body(hiked_on=tomorrow))
    assert (response.status_code, code(response)) == (422, "validation_error")
    assert response.json()["error"]["details"]["fields"][0]["field"] == "hiked_on"
    assert await db[REVIEWS].count_documents({}) == 0
    await write(client, trail["slug"], hiked_on=today().isoformat())


@pytest.mark.parametrize(
    "overrides",
    [
        {"rating": 0},
        {"rating": 6},
        {"rating": 4.5},
        {"rating": "5"},
        {"text": "a" * 2001},
        {"hiked_on": "01.08.2026"},
        {"hiked_on": "2026-02-30"},
        {"extra": True},
    ],
)
async def test_invalid_body_is_422(
    client: AsyncClient, db: Database, login_as: LoginAs, overrides: dict[str, Any]
) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(db)
    response = await client.put(f"{url(trail['slug'])}/me", json=body(**overrides))
    assert (response.status_code, code(response)) == (422, "validation_error")


async def test_text_may_be_empty_or_2000_characters(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    assert (await write(client, (await trail_factory(db))["slug"], text=""))["text"] == ""
    long = await write(client, (await trail_factory(db))["slug"], text="ă" * 2000)
    assert len(long["text"]) == 2000


async def test_requires_session(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    for method, path, payload in (
        ("PUT", f"{url(trail['slug'])}/me", body()),
        ("DELETE", f"{url(trail['slug'])}/me", None),
        ("POST", f"/api/v1/reviews/{uuid.uuid4()}/helpful", None),
    ):
        response = await client.request(method, path, json=payload)
        assert (response.status_code, code(response)) == (401, "unauthorized"), method


async def test_unverified_email_is_403(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    review = await review_row(db, trail, await user_factory(db), 4)
    await login_as(await user_factory(db))
    response = await client.put(f"{url(trail['slug'])}/me", json=body())
    assert (response.status_code, code(response)) == (403, "email_not_verified")
    response = await client.post(f"/api/v1/reviews/{review['_id']}/helpful")
    assert (response.status_code, code(response)) == (403, "email_not_verified")


async def test_at_most_ten_new_reviews_per_day(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    for _ in range(DAILY_LIMIT - 1):
        await review_row(db, await trail_factory(db), user, 4)
    await review_row(db, await trail_factory(db), user, 4, minutes_ago=25 * 60)  # yesterday
    last = await trail_factory(db)
    await write(client, last["slug"])
    await write(client, last["slug"], rating=2)  # updating is not a new review
    response = await client.put(f"{url((await trail_factory(db))['slug'])}/me", json=body())
    assert (response.status_code, code(response)) == (429, "rate_limited")
    assert response.headers["Retry-After"]


async def test_helpful_is_once_per_user_and_not_for_own_review(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    author = await as_user(db, login_as)
    trail = await trail_factory(db)
    review_id = (await write(client, trail["slug"]))["id"]
    helpful = f"/api/v1/reviews/{review_id}/helpful"

    own = await client.post(helpful)
    assert (own.status_code, code(own)) == (422, "own_review")

    await as_user(db, login_as)
    first = await client.post(helpful)
    again = await client.post(helpful)
    assert (first.status_code, first.json()) == (200, {"helpful_count": 1})
    assert (again.status_code, again.json()) == (200, {"helpful_count": 1})
    await as_user(db, login_as)
    assert (await client.post(helpful)).json() == {"helpful_count": 2}
    assert await db[REVIEW_HELPFUL].count_documents({"review_id": uuid.UUID(review_id)}) == 2

    await login_as(author)
    page = (await client.get(url(trail["slug"]))).json()
    assert page["items"][0]["helpful_count"] == 2


async def test_helpful_on_missing_or_hidden_review_is_404(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    hidden = await review_row(db, trail, await user_factory(db), 3, status="hidden")
    await as_user(db, login_as)
    for review_id in (uuid.uuid4(), hidden["_id"]):
        response = await client.post(f"/api/v1/reviews/{review_id}/helpful")
        assert response.status_code == 404


async def test_deleting_a_review_removes_its_helpful_marks(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    author = await as_user(db, login_as)
    trail = await trail_factory(db)
    review_id = (await write(client, trail["slug"]))["id"]
    await as_user(db, login_as)
    await client.post(f"/api/v1/reviews/{review_id}/helpful")
    await login_as(author)
    await client.delete(f"{url(trail['slug'])}/me")
    assert await db[REVIEW_HELPFUL].count_documents({}) == 0


async def test_retired_trail_review_can_still_be_deleted(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    trail = await trail_factory(db, status="retired")
    await review_row(db, trail, user, 4)
    assert (await client.put(f"{url(trail['slug'])}/me", json=body())).status_code == 410
    assert (await client.delete(f"{url(trail['slug'])}/me")).status_code == 204
    assert await db[REVIEWS].count_documents({}) == 0


async def test_export_and_delete(db: Database) -> None:
    user = await verified_user(db)
    other = await verified_user(db)
    trail = await trail_factory(db, slug="bucegi")
    mine = await review_row(db, trail, user, 5, helpful_count=1)
    theirs = await review_row(db, trail, other, 3, helpful_count=1)
    await db[REVIEW_HELPFUL].insert_many(
        [
            {"_id": uuid.uuid4(), "review_id": mine["_id"], "user_id": other["_id"],
             "created_at": mine["created_at"]},
            {"_id": uuid.uuid4(), "review_id": theirs["_id"], "user_id": user["_id"],
             "created_at": theirs["created_at"]},
        ]
    )  # fmt: skip

    exported = await export_user_data(db, user["_id"])
    assert [(r["id"], r["trail_slug"], r["rating"]) for r in exported["reviews"]] == [
        (str(mine["_id"]), "bucegi", 5)
    ]
    assert exported["reviews"][0]["created_at"].endswith("Z")
    assert [h["review_id"] for h in exported["review_helpful"]] == [str(theirs["_id"])]

    await delete_user_data(db, user["_id"])
    assert await db[REVIEWS].count_documents({"user_id": user["_id"]}) == 0
    assert await db[REVIEW_HELPFUL].count_documents({}) == 0
    kept = await db[REVIEWS].find_one({"_id": theirs["_id"]})
    assert kept is not None
    assert kept["helpful_count"] == 0
    await delete_user_data(db, user["_id"])  # idempotent
