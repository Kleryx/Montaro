"""PUT/DELETE/GET /api/v1/me/saved-trails: idempotency, order, retired trails, limit, auth,
data export and delete."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.saved_trails.delete import delete_user_data
from montaro_api.modules.saved_trails.export import export_user_data
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from montaro_api.modules.saved_trails.service import MAX_SAVED

URL = "/api/v1/me/saved-trails"
LoginAs = Any

pytestmark = pytest.mark.usefixtures("db")


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


async def saved_row(db: Database, user: Document, trail: Document, minutes_ago: int) -> None:
    await db[SAVED_TRAILS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user["_id"],
            "trail_id": trail["_id"],
            "saved_at": datetime.now(UTC) - timedelta(minutes=minutes_ago),
        }
    )


async def test_put_twice_keeps_one_row(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    trail = await trail_factory(db)
    first = await client.put(f"{URL}/{trail['_id']}")
    second = await client.put(f"{URL}/{trail['_id']}")
    assert (first.status_code, second.status_code) == (204, 204)
    assert await db[SAVED_TRAILS].count_documents({"user_id": user["_id"]}) == 1
    ids = (await client.get(f"{URL}/ids")).json()
    assert ids == {"ids": [str(trail["_id"])]}


async def test_delete_twice_is_204(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    trail = await trail_factory(db)
    await client.put(f"{URL}/{trail['_id']}")
    first = await client.delete(f"{URL}/{trail['_id']}")
    second = await client.delete(f"{URL}/{trail['_id']}")
    assert (first.status_code, second.status_code) == (204, 204)
    assert await db[SAVED_TRAILS].count_documents({"user_id": user["_id"]}) == 0


async def test_unknown_trail_is_404(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    response = await client.put(f"{URL}/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "trail_not_found"


async def test_list_is_newest_first_with_retired(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    old = await trail_factory(db, slug="vechi")
    retired = await trail_factory(db, slug="retras", status="retired")
    new = await trail_factory(db, slug="nou")
    await saved_row(db, user, old, minutes_ago=30)
    await saved_row(db, user, retired, minutes_ago=20)
    await saved_row(db, user, new, minutes_ago=10)

    body = (await client.get(URL)).json()
    assert [i["trail"]["slug"] for i in body["items"]] == ["nou", "retras", "vechi"]
    assert [i["trail"]["status"] for i in body["items"]] == ["active", "retired", "active"]
    assert body["next_cursor"] is None
    saved_at = [datetime.fromisoformat(i["saved_at"]) for i in body["items"]]
    assert saved_at == sorted(saved_at, reverse=True)


async def test_cursor_pages_through_all(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    for i in range(5):
        await saved_row(db, user, await trail_factory(db, slug=f"t{i}"), minutes_ago=i)

    seen: list[str] = []
    cursor: str | None = None
    while True:
        params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
        body = (await client.get(URL, params=params)).json()
        seen += [i["trail"]["slug"] for i in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert seen == ["t0", "t1", "t2", "t3", "t4"]


async def test_invalid_cursor_is_422(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    assert (await client.get(URL, params={"cursor": "nu-e-cursor"})).status_code == 422


async def test_limit_reached(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    now = datetime.now(UTC)
    await db[SAVED_TRAILS].insert_many(
        [
            {"_id": uuid.uuid4(), "user_id": user["_id"], "trail_id": uuid.uuid4(), "saved_at": now}
            for _ in range(MAX_SAVED)
        ]
    )
    trail = await trail_factory(db)
    response = await client.put(f"{URL}/{trail['_id']}")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "saved_limit_reached"


async def test_other_users_do_not_see_my_list(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    owner = await user_factory(db)
    await saved_row(db, owner, await trail_factory(db), minutes_ago=1)
    await logged_in(db, login_as)
    assert (await client.get(URL)).json()["items"] == []
    assert (await client.get(f"{URL}/ids")).json() == {"ids": []}


@pytest.mark.parametrize(
    ("method", "path"),
    [("put", "/{id}"), ("delete", "/{id}"), ("get", ""), ("get", "/ids")],
)
async def test_requires_session(client: AsyncClient, method: str, path: str) -> None:
    response = await client.request(method.upper(), URL + path.format(id=uuid.uuid4()))
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_export_and_delete(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    trail = await trail_factory(db, slug="bucegi")
    await saved_row(db, user, trail, minutes_ago=5)
    await saved_row(db, other, trail, minutes_ago=5)

    exported = await export_user_data(db, user["_id"])
    assert [(s["trail_id"], s["slug"]) for s in exported["saved_trails"]] == [
        (str(trail["_id"]), "bucegi")
    ]
    assert exported["saved_trails"][0]["saved_at"].endswith("Z")

    await delete_user_data(db, user["_id"])
    assert await db[SAVED_TRAILS].count_documents({"user_id": user["_id"]}) == 0
    assert await db[SAVED_TRAILS].count_documents({"user_id": other["_id"]}) == 1
