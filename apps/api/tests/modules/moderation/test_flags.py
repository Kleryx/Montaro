"""User flags: validation, duplicates and the automatic hide at three flags."""

import uuid

from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.moderation.schema import FLAGS, MODERATION_ITEMS
from tests.factories import user_factory

from .conftest import (
    FakeHandler,
    Login,
    audit_entries,
    flag,
    flag_as_new_users,
    moderator,
)


async def test_a_flag_is_recorded(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    author, reporter = await user_factory(db), await user_factory(db)
    target = review.add(author)
    await login_as(reporter)
    response = await flag(client, "review", target, "offensive", text="Jignitor")
    assert response.status_code == 201
    body = response.json()
    assert body["target"] == {"type": "review", "id": str(target)}
    assert body["reason"] == "offensive"
    stored = await db[FLAGS].find_one({"target_id": target})
    assert stored is not None
    assert (stored["user_id"], stored["text"]) == (reporter["_id"], "Jignitor")
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    assert (item["status"], item["flags_count"], item["reasons"]) == ("open", 1, ["offensive"])
    assert item["auto_hidden"] is False
    assert review.calls == []  # one flag hides nothing


async def test_requires_login(client: AsyncClient, db: Database, review: FakeHandler) -> None:
    target = review.add(await user_factory(db))
    assert (await flag(client, "review", target)).status_code == 401


async def test_second_flag_of_the_same_user_is_409(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await login_as(await user_factory(db))
    assert (await flag(client, "review", target)).status_code == 201
    again = await flag(client, "review", target, "other")
    assert (again.status_code, again.json()["error"]["code"]) == (409, "already_flagged")
    assert await db[FLAGS].count_documents({}) == 1
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    assert item["flags_count"] == 1
    # The same user can flag other content.
    other = review.add(await user_factory(db))
    assert (await flag(client, "review", other)).status_code == 201


async def test_three_different_users_hide_the_content_once(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await flag_as_new_users(client, db, login_as, "review", target, 2)
    assert review.calls == []
    await flag_as_new_users(client, db, login_as, "review", target, 1)
    assert review.called("hide") == [target]
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    assert (item["flags_count"], item["auto_hidden"], item["status"]) == (3, True, "open")
    await flag_as_new_users(client, db, login_as, "review", target, 2)  # more flags: no new hide
    assert review.called("hide") == [target]
    assert (await db[MODERATION_ITEMS].find_one({"target_id": target}))["flags_count"] == 5  # type: ignore[index]
    entries = await audit_entries(db, "moderation.auto_hide")
    assert len(entries) == 1
    assert entries[0]["actor_id"] is None
    assert entries[0]["target_id"] == str(target)


async def test_flags_on_different_targets_are_counted_separately(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler, photo: FakeHandler
) -> None:
    author = await user_factory(db)
    one, two = review.add(author), photo.add(author)
    await flag_as_new_users(client, db, login_as, "review", one, 2)
    await flag_as_new_users(client, db, login_as, "photo", two, 2)
    assert review.calls == [] and photo.calls == []  # noqa: PT018


async def test_reasons_are_collected_without_duplicates(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await flag_as_new_users(
        client, db, login_as, "review", target, 3, reasons=("spam", "offensive", "spam")
    )
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    assert sorted(item["reasons"]) == ["offensive", "spam"]


async def test_type_without_handler_and_missing_content(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    await login_as(await user_factory(db))
    unsupported = await flag(client, "answer", uuid.uuid4())
    assert (unsupported.status_code, unsupported.json()["error"]["code"]) == (
        422,
        "unsupported_target",
    )
    missing = await flag(client, "review", uuid.uuid4())
    assert missing.status_code == 404
    assert await db[FLAGS].count_documents({}) == 0


async def test_body_is_validated(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await login_as(await user_factory(db))
    assert (await flag(client, "review", target, "rude")).status_code == 422
    assert (await flag(client, "review", target, text="x" * 501)).status_code == 422
    assert (await flag(client, "comment", target)).status_code == 422
    assert (await flag(client, "review", target, text="x" * 500)).status_code == 201


async def test_a_new_flag_reopens_a_decided_case(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await flag_as_new_users(client, db, login_as, "review", target, 1)
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    await moderator(db, login_as)
    approved = await client.post(
        f"/api/v1/admin/moderation/items/{item['_id']}/decision", json={"action": "approve"}
    )
    assert approved.status_code == 200
    await flag_as_new_users(client, db, login_as, "review", target, 1)
    reopened = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert reopened is not None
    assert reopened["_id"] == item["_id"]
    assert (reopened["status"], reopened["flags_count"], reopened["auto_hidden"]) == (
        "open",
        1,
        False,
    )
    assert reopened["decision"] is None
    assert await db[MODERATION_ITEMS].count_documents({}) == 1
