"""The moderators' queue: roles, shape, filters, pagination and pre-moderation."""

import uuid
from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.moderation.schema import MODERATION_ITEMS
from tests.factories import user_factory

from .conftest import FakeHandler, Login, flag_as_new_users, moderator

QUEUE = "/api/v1/admin/moderation/queue"


async def test_only_moderators_and_admins_can_read_the_queue(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    assert (await client.get(QUEUE)).status_code == 401
    await login_as(await user_factory(db))
    assert (await client.get(QUEUE)).status_code == 403
    await login_as(await user_factory(db), roles=["editor"])
    assert (await client.get(QUEUE)).status_code == 403
    await moderator(db, login_as, "moderator")
    assert (await client.get(QUEUE)).status_code == 200
    await moderator(db, login_as, "admin")
    assert (await client.get(QUEUE)).status_code == 200


async def test_item_shape_with_preview_and_flag_data(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    author = await user_factory(db, display_name="Dan Ionescu")
    target = review.add(author, text="Vorbe urâte", image_url="https://img.example/x.webp")
    await flag_as_new_users(client, db, login_as, "review", target, 3, ("spam", "offensive"))
    await moderator(db, login_as)
    page = (await client.get(QUEUE)).json()
    assert page["next_cursor"] is None
    [item] = page["items"]
    assert item["target"] == {"type": "review", "id": str(target)}
    assert item["flags_count"] == 3
    assert sorted(item["reasons"]) == ["offensive", "spam"]
    assert item["auto_hidden"] is True
    assert item["status"] == "open"
    assert item["preview"] == {
        "text": "Vorbe urâte",
        "image_url": "https://img.example/x.webp",
        "author": {"id": str(author["_id"]), "display_name": "Dan Ionescu"},
    }
    assert item["created_at"]
    assert set(item) == {
        "id", "target", "flags_count", "reasons", "preview", "auto_hidden", "created_at", "status",
    }  # fmt: skip


async def test_filters_by_type_and_status(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler, photo: FakeHandler
) -> None:
    author = await user_factory(db)
    a, b = review.add(author), photo.add(author)
    await flag_as_new_users(client, db, login_as, "review", a, 1)
    await flag_as_new_users(client, db, login_as, "photo", b, 1)
    await moderator(db, login_as)
    both = (await client.get(QUEUE)).json()["items"]
    assert {i["target"]["type"] for i in both} == {"review", "photo"}
    only = (await client.get(QUEUE, params={"type": "photo"})).json()["items"]
    assert [i["target"]["id"] for i in only] == [str(b)]
    assert (await client.get(QUEUE, params={"status": "resolved"})).json()["items"] == []

    item = next(i for i in both if i["target"]["id"] == str(a))
    await client.post(
        f"{QUEUE.rsplit('/', 1)[0]}/items/{item['id']}/decision", json={"action": "hide"}
    )
    open_now = (await client.get(QUEUE)).json()["items"]
    assert [i["target"]["id"] for i in open_now] == [str(b)]
    resolved = (await client.get(QUEUE, params={"status": "resolved"})).json()["items"]
    assert [(i["target"]["id"], i["status"]) for i in resolved] == [(str(a), "resolved")]
    assert (await client.get(QUEUE, params={"status": "pending"})).status_code == 422
    assert (await client.get(QUEUE, params={"type": "comment"})).status_code == 422


async def test_pagination_oldest_open_first(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    author = await user_factory(db)
    targets = [review.add(author) for _ in range(5)]
    for target in targets:
        await flag_as_new_users(client, db, login_as, "review", target, 1)
    for index, target in enumerate(targets):  # spread creation times
        await db[MODERATION_ITEMS].update_one(
            {"target_id": target}, {"$set": {"created_at": m.now() - timedelta(hours=10 - index)}}
        )
    await moderator(db, login_as)
    seen: list[str] = []
    params: dict[str, Any] = {"limit": 2}
    for _ in range(4):
        page = (await client.get(QUEUE, params=params)).json()
        seen += [i["target"]["id"] for i in page["items"]]
        if not page["next_cursor"]:
            break
        params["cursor"] = page["next_cursor"]
    assert seen == [str(t) for t in targets]
    assert (await client.get(QUEUE, params={"cursor": "bad"})).status_code == 422


async def test_queue_combines_flags_and_pre_moderation(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler, photo: FakeHandler
) -> None:
    author = await user_factory(db, display_name="Ana")
    flagged = review.add(author, text="Semnalat")
    waiting = photo.add(author, text="Așteaptă", image_url="https://img.example/p.webp")
    also_flagged = photo.add(author)
    photo.pending = [
        {"id": waiting, "created_at": m.now() - timedelta(hours=2)},
        {"id": also_flagged, "created_at": m.now() - timedelta(hours=1)},
    ]
    await flag_as_new_users(client, db, login_as, "review", flagged, 1)
    await flag_as_new_users(client, db, login_as, "photo", also_flagged, 1)
    await moderator(db, login_as)

    items = (await client.get(QUEUE)).json()["items"]
    by_target = {i["target"]["id"]: i for i in items}
    assert set(by_target) == {str(flagged), str(waiting), str(also_flagged)}
    assert by_target[str(waiting)]["flags_count"] == 0
    assert by_target[str(waiting)]["reasons"] == []
    assert by_target[str(waiting)]["preview"]["image_url"] == "https://img.example/p.webp"
    assert by_target[str(flagged)]["flags_count"] == 1
    assert by_target[str(also_flagged)]["flags_count"] == 1  # one item for flag and review
    assert await db[MODERATION_ITEMS].count_documents({}) == 3

    again = (await client.get(QUEUE)).json()["items"]  # reading twice adds nothing
    assert {i["id"] for i in again} == {i["id"] for i in items}
    assert await db[MODERATION_ITEMS].count_documents({}) == 3


async def test_pre_moderation_items_are_not_listed_as_resolved_or_by_other_status(
    client: AsyncClient, db: Database, login_as: Login, photo: FakeHandler
) -> None:
    author = await user_factory(db)
    waiting = photo.add(author)
    photo.pending = [{"id": waiting, "created_at": m.now()}]
    await moderator(db, login_as)
    assert (await client.get(QUEUE, params={"status": "resolved"})).json()["items"] == []
    assert await db[MODERATION_ITEMS].count_documents({}) == 0  # only the open view syncs
    assert len((await client.get(QUEUE, params={"type": "photo"})).json()["items"]) == 1


async def test_content_that_no_longer_exists_is_closed_not_shown(
    client: AsyncClient, db: Database, login_as: Login, review: FakeHandler
) -> None:
    target = review.add(await user_factory(db))
    await flag_as_new_users(client, db, login_as, "review", target, 1)
    review.items.clear()  # deleted elsewhere
    await moderator(db, login_as)
    assert (await client.get(QUEUE)).json()["items"] == []
    item = await db[MODERATION_ITEMS].find_one({"target_id": target})
    assert item is not None
    assert (item["status"], item["decision"]) == ("resolved", "target_missing")


async def test_type_without_a_handler_still_shows_an_empty_preview(
    client: AsyncClient, db: Database, login_as: Login, handlers: dict[str, Any]
) -> None:
    now = m.now()
    await db[MODERATION_ITEMS].insert_one(
        {
            "_id": uuid.uuid4(), "target_type": "answer", "target_id": uuid.uuid4(),
            "status": "open", "flags_count": 1, "reasons": ["spam"], "auto_hidden": False,
            "created_at": now,
        }
    )  # fmt: skip
    await moderator(db, login_as)
    [item] = (await client.get(QUEUE)).json()["items"]
    assert item["preview"] == {
        "text": None,
        "image_url": None,
        "author": {"id": None, "display_name": ""},
    }
