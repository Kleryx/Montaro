"""Decisions: the right handler method, the audit trail and suspensions."""

import uuid
from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.moderation.schema import MODERATION_ITEMS
from tests.factories import user_factory

from .conftest import FakeHandler, Login, audit_entries, flag_as_new_users, moderator

ITEMS = "/api/v1/admin/moderation/items"


async def flagged(
    client: AsyncClient, db: Database, login_as: Login, handler: FakeHandler, kind: str = "review"
) -> tuple[Document, uuid.UUID, Document]:
    author = await user_factory(db, display_name="Autor")
    target = handler.add(author, text="Conținut")
    await flag_as_new_users(client, db, login_as, kind, target, 1)
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    return author, target, item


async def decide(client: AsyncClient, item: Document, **body: Any) -> Any:
    return await client.post(f"{ITEMS}/{item['_id']}/decision", json=body)


async def test_approve_unhides_and_resolves(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, target, item = await flagged(client, db, login_as, review)
    actor = await moderator(db, login_as)
    response = await decide(client, item, action="approve", note="Nu încalcă regulile")
    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["id"]) == ("resolved", str(item["_id"]))
    assert body["preview"]["text"] == "Conținut"
    assert review.calls == [("unhide", target)]
    stored = await db[MODERATION_ITEMS].find_one({"_id": item["_id"]})
    assert stored is not None
    assert (stored["status"], stored["decision"], stored["note"]) == (
        "resolved", "approve", "Nu încalcă regulile",
    )  # fmt: skip
    assert stored["resolved_by"] == actor["_id"]
    [entry] = await audit_entries(db)
    assert entry["action"] == "moderation.approve"
    assert entry["actor_id"] == actor["_id"]
    assert (entry["target_type"], entry["target_id"]) == ("review", str(target))
    assert entry["after"]["note"] == "Nu încalcă regulile"
    assert entry["after"]["item_id"] == str(item["_id"])
    assert entry["before"]["status"] == "open"


async def test_hide_keeps_content_hidden(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, target, item = await flagged(client, db, login_as, review)
    await moderator(db, login_as, "admin")
    assert (await decide(client, item, action="hide")).status_code == 200
    assert review.calls == [("hide", target)]
    [entry] = await audit_entries(db)
    assert entry["action"] == "moderation.hide"


async def test_delete_removes_the_content_but_still_returns_its_preview(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, target, item = await flagged(client, db, login_as, review)
    await moderator(db, login_as)
    response = await decide(client, item, action="delete")
    assert response.status_code == 200
    assert review.calls == [("delete", target)]
    assert response.json()["preview"]["text"] == "Conținut"
    [entry] = await audit_entries(db)
    assert entry["action"] == "moderation.delete"


async def test_each_type_uses_its_own_handler(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler, photo: FakeHandler
) -> None:
    _, target, item = await flagged(client, db, login_as, photo, "photo")
    await moderator(db, login_as)
    await decide(client, item, action="hide")
    assert photo.calls == [("hide", target)]
    assert review.calls == []


async def test_suspension_sets_banned_until(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    for days in (7, 30):
        author, _, item = await flagged(client, db, login_as, review)
        await moderator(db, login_as)
        assert (await decide(client, item, action="delete", ban_user_days=days)).status_code == 200
        user = await db[m.USERS].find_one({"_id": author["_id"]})
        assert user is not None
        expected = m.now() + timedelta(days=days)
        assert abs((user["banned_until"] - expected).total_seconds()) < 60
        entry = (await audit_entries(db))[-1]
        assert entry["after"]["ban_user_days"] == days
        assert entry["after"]["banned_user_id"] == str(author["_id"])


async def test_no_suspension_for_zero_or_null_and_never_for_approval(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    for extra in ({"ban_user_days": 0}, {"ban_user_days": None}, {}):
        author, _, item = await flagged(client, db, login_as, review)
        await moderator(db, login_as)
        assert (await decide(client, item, action="hide", **extra)).status_code == 200
        user = await db[m.USERS].find_one({"_id": author["_id"]})
        assert user is not None
        assert user.get("banned_until") is None
    author, _, item = await flagged(client, db, login_as, review)
    await moderator(db, login_as)
    refused = await decide(client, item, action="approve", ban_user_days=7)
    assert refused.status_code == 422
    assert review.called("unhide") == []
    assert (await db[MODERATION_ITEMS].find_one({"_id": item["_id"]}))["status"] == "open"  # type: ignore[index]


async def test_a_longer_existing_suspension_is_not_shortened(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    author, _, item = await flagged(client, db, login_as, review)
    later = m.now() + timedelta(days=90)
    await db[m.USERS].update_one({"_id": author["_id"]}, {"$set": {"banned_until": later}})
    await moderator(db, login_as)
    await decide(client, item, action="hide", ban_user_days=7)
    user = await db[m.USERS].find_one({"_id": author["_id"]})
    assert user is not None
    assert abs((user["banned_until"] - later).total_seconds()) < 1


async def test_invalid_requests(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, _, item = await flagged(client, db, login_as, review)
    await moderator(db, login_as)
    for body in (
        {"action": "ban"},
        {"action": "hide", "ban_user_days": 14},
        {"action": "hide", "note": "x" * 501},
        {},
    ):
        assert (await decide(client, item, **body)).status_code == 422
    missing = await client.post(f"{ITEMS}/{uuid.uuid4()}/decision", json={"action": "hide"})
    assert missing.status_code == 404
    assert review.calls == []


async def test_an_item_is_decided_once(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, _, item = await flagged(client, db, login_as, review)
    await moderator(db, login_as)
    assert (await decide(client, item, action="hide")).status_code == 200
    again = await decide(client, item, action="delete")
    assert (again.status_code, again.json()["error"]["code"]) == (409, "conflict")
    assert len(review.calls) == 1
    assert len(await audit_entries(db)) == 1


async def test_only_moderators_can_decide(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    _, _, item = await flagged(client, db, login_as, review)
    assert (await decide(client, item, action="hide")).status_code == 403  # last flagger
    await login_as(await user_factory(db), roles=["guide"])
    assert (await decide(client, item, action="hide")).status_code == 403
    assert review.calls == []


async def test_content_that_waits_for_review_can_be_approved(
    client: AsyncClient, db: Database, login_as: Login, photo: FakeHandler
) -> None:
    author = await user_factory(db)
    target = photo.add(author)
    photo.pending = [{"id": target, "created_at": m.now()}]
    await moderator(db, login_as)
    [item] = (await client.get("/api/v1/admin/moderation/queue")).json()["items"]
    response = await client.post(f"{ITEMS}/{item['id']}/decision", json={"action": "approve"})
    assert response.status_code == 200
    assert photo.calls == [("unhide", target)]
    assert (await client.get("/api/v1/admin/moderation/queue")).json()["items"] == []
