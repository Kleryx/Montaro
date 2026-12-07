"""The `review` moderation handler: preview, hide, unhide and delete."""

import uuid

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.registry import collect_moderation_handlers
from montaro_api.modules.reviews import moderation
from montaro_api.modules.reviews.schema import REVIEW_HELPFUL, REVIEWS
from tests.factories import trail_factory, user_factory

from .conftest import LoginAs, as_user, review_row, url

pytestmark = pytest.mark.usefixtures("db")

handler = moderation.HANDLERS["review"]


def test_handler_is_discovered() -> None:
    assert set(moderation.HANDLERS) == {"review"}
    assert "review" in collect_moderation_handlers()


async def test_preview_shows_rating_text_and_author(db: Database) -> None:
    author = await user_factory(db, display_name="Ana Pop")
    review = await review_row(db, await trail_factory(db), author, 2)
    await db[REVIEWS].update_one({"_id": review["_id"]}, {"$set": {"text": "Potecă ruptă."}})
    preview = await handler.preview(db, review["_id"])
    assert preview == {
        "text": "2/5 · 2026-08-01\nPotecă ruptă.",
        "image_url": None,
        "author": {"id": author["_id"], "display_name": "Ana Pop"},
    }
    assert await handler.preview(db, uuid.uuid4()) is None


async def test_hide_and_unhide(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    review = await review_row(db, trail, await user_factory(db), 5)
    await review_row(db, trail, await user_factory(db), 3)

    await handler.hide(db, review["_id"])
    await as_user(db, login_as)
    page = (await client.get(url(trail["slug"]))).json()
    assert str(review["_id"]) not in [i["id"] for i in page["items"]]
    assert (page["summary"]["count"], page["summary"]["average"]) == (1, 3.0)
    helpful = await client.post(f"/api/v1/reviews/{review['_id']}/helpful")
    assert helpful.status_code == 404

    await handler.unhide(db, review["_id"])
    page = (await client.get(url(trail["slug"]))).json()
    assert str(review["_id"]) in [i["id"] for i in page["items"]]
    assert (page["summary"]["count"], page["summary"]["average"]) == (2, 4.0)


async def test_delete_removes_the_review_and_its_helpful_marks(db: Database) -> None:
    review = await review_row(db, await trail_factory(db), await user_factory(db), 4)
    voter = await user_factory(db)
    await db[REVIEW_HELPFUL].insert_one(
        {"_id": uuid.uuid4(), "review_id": review["_id"], "user_id": voter["_id"],
         "created_at": review["created_at"]}
    )  # fmt: skip
    await handler.delete(db, review["_id"])
    assert await db[REVIEWS].count_documents({}) == 0
    assert await db[REVIEW_HELPFUL].count_documents({}) == 0
    await handler.delete(db, review["_id"])  # idempotent
