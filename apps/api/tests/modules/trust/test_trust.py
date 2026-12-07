"""Trust levels and the limits for new accounts on reviews, photo uploads and trail reports."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.modules.moderation.schema import MODERATION_ITEMS
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.reviews.schema import REVIEWS
from montaro_api.modules.trail_reports import service as reports_service
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS
from montaro_api.modules.trust import service
from montaro_api.modules.trust.service import classify, has_link, user_level
from tests.factories import trail_factory, user_factory

LoginAs = Any
DAY = timedelta(days=1)

# --- levels at the limits (no database) -------------------------------------------------------


@pytest.mark.parametrize(
    ("age", "contributions", "decisions", "expected"),
    [
        (7 * DAY - timedelta(seconds=1), 50, 0, "new"),  # account under 7 days
        (7 * DAY, 3, 0, "regular"),  # exactly 7 days and 3 contributions
        (30 * DAY, 2, 0, "new"),  # under 3 contributions
        (30 * DAY, 3, 0, "regular"),
        (30 * DAY, 19, 0, "regular"),
        (30 * DAY, 20, 0, "trusted"),  # exactly 20 contributions
        (30 * DAY, 20, 1, "regular"),  # a moderation decision against them
        (7 * DAY, 20, 0, "trusted"),
    ],
)
def test_levels_at_the_limits(
    age: timedelta, contributions: int, decisions: int, expected: str
) -> None:
    assert classify(age, contributions, decisions) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Vezi http://exemplu.ro", True),
        ("Vezi https://exemplu.ro/traseu", True),
        ("HTTPS://EXEMPLU.RO", True),
        ("detalii pe www.exemplu.ro", True),
        ("Potecă bine marcată, multă umbră.", False),
        ("Am plecat la ora 7.www", False),
        ("", False),
        (None, False),
    ],
)
def test_links_are_detected(text: str | None, expected: bool) -> None:
    assert has_link(text) is expected


def test_daily_limits_of_new_accounts() -> None:
    assert service.DAILY_LIMITS == {"review": 3, "photo": 5, "report": 2}


# --- helpers ------------------------------------------------------------------------------------


async def make_user(db: Database, *, days_old: float = 0, **fields: Any) -> Document:
    created = m.now() - timedelta(days=days_old)
    return await user_factory(
        db, email_verified_at=m.now(), created_at=created, updated_at=created, **fields
    )


async def add_reviews(
    db: Database, user: Document, n: int, *, status: str = "visible", hours_ago: float = 48
) -> list[Document]:
    stamp = m.now() - timedelta(hours=hours_ago)
    docs = []
    for _ in range(n):
        trail = await trail_factory(db)
        doc = {
            "_id": uuid.uuid4(), "trail_id": trail["_id"], "user_id": user["_id"], "rating": 4,
            "text": "", "hiked_on": "2026-08-01", "status": status, "helpful_count": 0,
            "created_at": stamp, "updated_at": stamp,
        }  # fmt: skip
        await db[REVIEWS].insert_one(doc)
        docs.append(doc)
    return docs


async def add_report(db: Database, user: Document, status: str = "visible") -> None:
    trail = await trail_factory(db)
    hiked = date.today() - timedelta(days=2)
    await db[TRAIL_REPORTS].insert_one(
        {
            "_id": uuid.uuid4(),
            "trail_id": trail["_id"],
            "author_id": user["_id"],
            "hiked_on": datetime(hiked.year, hiked.month, hiked.day, tzinfo=UTC),
            "conditions": ["mud"],
            "text": None,
            "status": status,
            "created_at": m.now() - timedelta(days=2),
        }  # fmt: skip
    )


def review_body(**overrides: Any) -> dict[str, Any]:
    base = {
        "rating": 4,
        "text": "Potecă bine marcată, multă umbră.",
        "hiked_on": (date.today() - timedelta(days=3)).isoformat(),
    }
    return {**base, **overrides}


def report_body(**overrides: Any) -> dict[str, Any]:
    base = {
        "hiked_on": (reports_service.today() - DAY).isoformat(),
        "conditions": ["snow"],
        "text": "Zăpadă de la cabană în sus.",
    }
    return {**base, **overrides}


def upload_body(target: Document) -> dict[str, Any]:
    return {
        "content_type": "image/jpeg",
        "size_bytes": 1000,
        "target": {"type": "trail", "id": str(target["_id"])},
    }


def error(response: Any) -> tuple[int, str]:
    return response.status_code, str(response.json()["error"]["code"])


async def put_review(client: AsyncClient, slug: str, **overrides: Any) -> Any:
    return await client.put(f"/api/v1/trails/{slug}/reviews/me", json=review_body(**overrides))


# --- levels from the database --------------------------------------------------------------------


async def test_level_from_account_age_and_contributions(db: Database) -> None:
    fresh = await make_user(db, days_old=6.9)
    await add_reviews(db, fresh, 25)
    assert await user_level(db, fresh["_id"]) == "new"

    week = await make_user(db, days_old=7.01)
    await add_reviews(db, week, 2)
    await add_reviews(db, week, 5, status="hidden")  # hidden ones do not count
    assert await user_level(db, week["_id"]) == "new"
    await add_report(db, week)  # reports count too
    assert await user_level(db, week["_id"]) == "regular"

    many = await make_user(db, days_old=30)
    await add_reviews(db, many, 19)
    assert await user_level(db, many["_id"]) == "regular"
    await db[PHOTOS].insert_one(  # photos count too (inserted raw: only the fields counted)
        {"_id": uuid.uuid4(), "author_id": many["_id"], "status": "visible"},
        bypass_document_validation=True,
    )
    assert await user_level(db, many["_id"]) == "trusted"


async def test_a_recent_moderation_decision_keeps_a_user_regular(db: Database) -> None:
    user = await make_user(db, days_old=200)
    reviews = await add_reviews(db, user, 20)
    await add_reviews(db, user, 1, status="hidden")
    hidden = (await db[REVIEWS].find_one({"user_id": user["_id"], "status": "hidden"})) or {}
    item = {
        "_id": uuid.uuid4(), "target_type": "review", "target_id": hidden["_id"],
        "status": "resolved", "flags_count": 1, "reasons": ["spam"], "auto_hidden": False,
        "created_at": m.now() - timedelta(days=100), "resolved_by": None, "note": None,
        "decision": "hide", "resolved_at": m.now() - timedelta(days=91),
    }  # fmt: skip
    await db[MODERATION_ITEMS].insert_one(item)
    assert await user_level(db, user["_id"]) == "trusted"  # older than 90 days

    await db[MODERATION_ITEMS].update_one(
        {"_id": item["_id"]}, {"$set": {"resolved_at": m.now() - timedelta(days=89)}}
    )
    assert await user_level(db, user["_id"]) == "regular"

    await db[MODERATION_ITEMS].update_one({"_id": item["_id"]}, {"$set": {"decision": "approve"}})
    assert await user_level(db, user["_id"]) == "trusted"  # approved content is not against them

    # A suspension in the audit log counts even when the content itself was deleted.
    other = await make_user(db, days_old=200)
    await add_reviews(db, other, 20)
    await record_audit(
        db, uuid.uuid4(), "moderation.delete", "review", str(reviews[0]["_id"]), None,
        {"banned_user_id": str(other["_id"])}, None,
    )  # fmt: skip
    assert await user_level(db, other["_id"]) == "regular"


# --- limits on the routes ------------------------------------------------------------------------


async def test_new_account_gets_429_on_the_fourth_review_of_the_day(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await make_user(db)
    await login_as(user)
    first = await trail_factory(db)
    assert (await put_review(client, first["slug"])).status_code == 200
    for _ in range(2):
        assert (await put_review(client, (await trail_factory(db))["slug"])).status_code == 200
    # Updating one's own review is not a new review.
    assert (await put_review(client, first["slug"], rating=2)).status_code == 200

    response = await put_review(client, (await trail_factory(db))["slug"])
    assert error(response) == (429, "new_account_limit")
    body = response.json()["error"]
    assert body["message"].startswith("Conturile noi pot publica cel mult 3 recenzii pe zi")
    assert body["details"]["messages"]["en"].startswith("New accounts can post at most 3 reviews")
    assert body["details"]["limit"] == 3
    assert 0 < int(response.headers["Retry-After"]) <= 86400
    assert await db[REVIEWS].count_documents({"user_id": user["_id"]}) == 3


async def test_reviews_of_yesterday_do_not_count(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await make_user(db)
    await add_reviews(db, user, 3, hours_ago=25)
    await login_as(user)
    assert (await put_review(client, (await trail_factory(db))["slug"])).status_code == 200


async def test_link_in_a_new_account_review_gives_422(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await make_user(db, locale="en")
    await login_as(user)
    trail = await trail_factory(db)
    for text in ("Detalii pe https://exemplu.ro", "Vezi www.exemplu.ro", "http://x.ro"):
        response = await put_review(client, trail["slug"], text=text)
        assert error(response) == (422, "links_not_allowed")
        body = response.json()["error"]
        assert body["message"] == "New accounts cannot post links. Remove the link and try again."
        assert body["details"]["messages"]["ro"].startswith("Conturile noi nu pot publica linkuri")
    assert await db[REVIEWS].count_documents({}) == 0


async def test_regular_users_are_not_affected(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await make_user(db, days_old=30)
    await add_reviews(db, user, 3)
    await login_as(user)
    for _ in range(5):
        assert (await put_review(client, (await trail_factory(db))["slug"])).status_code == 200
    linked = await put_review(
        client, (await trail_factory(db))["slug"], text="Program cabană: https://exemplu.ro"
    )
    assert linked.status_code == 200
    trail = await trail_factory(db)
    for _ in range(3):
        response = await client.post(
            f"/api/v1/trails/{trail['slug']}/reports", json=report_body(text="www.exemplu.ro")
        )
        assert response.status_code == 201, response.text


async def test_new_account_report_limit_and_links(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await make_user(db)
    await login_as(user)
    trail = await trail_factory(db)
    url = f"/api/v1/trails/{trail['slug']}/reports"
    linked = await client.post(url, json=report_body(text="Vezi https://exemplu.ro"))
    assert error(linked) == (422, "links_not_allowed")
    for _ in range(2):
        assert (await client.post(url, json=report_body())).status_code == 201
    response = await client.post(url, json=report_body())
    assert error(response) == (429, "new_account_limit")
    assert response.json()["error"]["details"]["action"] == "report"
    assert await db[TRAIL_REPORTS].count_documents({}) == 2


async def test_new_account_photo_upload_limit(
    client: AsyncClient, db: Database, login_as: LoginAs, s3: Any
) -> None:
    user = await make_user(db)
    await login_as(user)
    target = await trail_factory(db)
    for _ in range(5):
        response = await client.post("/api/v1/photos/uploads", json=upload_body(target))
        assert response.status_code == 201, response.text
    response = await client.post("/api/v1/photos/uploads", json=upload_body(target))
    assert error(response) == (429, "new_account_limit")
    assert response.json()["error"]["details"]["limit"] == 5

    upload_id = uuid.uuid4()
    caption = await client.post(
        f"/api/v1/photos/uploads/{upload_id}/complete", json={"caption": "www.exemplu.ro"}
    )
    assert error(caption) == (422, "links_not_allowed")
