"""/api/v1/collections: CRUD, order, visibility, private plans, limits, export and delete."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import trail_factory, user_factory
from fastapi import Request
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.collections.delete import delete_user_data
from montaro_api.modules.collections.export import export_user_data
from montaro_api.modules.collections.schema import COLLECTIONS
from montaro_api.modules.collections.service import MAX_COLLECTIONS
from montaro_api.modules.plans.schema import PLANS

URL = "/api/v1/collections"
LoginAs = Any

pytestmark = pytest.mark.usefixtures("db")

LINE = {"type": "LineString", "coordinates": [[25.45, 45.4, 1200.0], [25.46, 45.42, 1500.0]]}


class _Anonymous:
    async def get_user(self, request: Request) -> None:
        return None


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


async def plan_row(db: Database, user: Document, visibility: str = "private") -> uuid.UUID:
    plan_id = uuid.uuid4()
    stamp = datetime(2026, 5, 1, 10, 0, tzinfo=UTC)
    await db[PLANS].insert_one(
        {
            "_id": plan_id,
            "user_id": user["_id"],
            "name": "Plan de test",
            "description": None,
            "profile": "hiking",
            "waypoints": [{"lon": 25.45, "lat": 45.4}, {"lon": 25.46, "lat": 45.42}],
            "geometry": LINE,
            "stats": {
                "length_m": 2300,
                "ascent_m": 300,
                "descent_m": 0,
                "duration_s": 3600,
                "min_ele_m": 1200,
                "max_ele_m": 1500,
            },
            "visibility": visibility,
            "created_at": stamp,
            "updated_at": stamp,
        }
    )
    return plan_id


async def new_collection(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await client.post(URL, json={"name": "Lacuri glaciare", **overrides})
    assert response.status_code == 201
    body: dict[str, Any] = response.json()
    return body


async def put_items(client: AsyncClient, collection_id: str, items: list[tuple[str, Any]]) -> Any:
    return await client.put(
        f"{URL}/{collection_id}/items",
        json={"items": [{"type": kind, "id": str(item_id)} for kind, item_id in items]},
    )


async def test_create_list_patch_delete(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = await new_collection(client, description="Retezat")
    assert created["visibility"] == "private"
    assert created["item_count"] == 0
    listing = (await client.get(URL)).json()
    assert [c["id"] for c in listing["items"]] == [created["id"]]

    patched = await client.patch(
        f"{URL}/{created['id']}", json={"name": "Ture de iarnă", "visibility": "link"}
    )
    assert patched.status_code == 200
    assert (patched.json()["name"], patched.json()["visibility"]) == ("Ture de iarnă", "link")
    cleared = await client.patch(f"{URL}/{created['id']}", json={"description": None})
    assert cleared.json()["description"] is None

    assert (await client.delete(f"{URL}/{created['id']}")).status_code == 204
    assert (await client.get(f"{URL}/{created['id']}")).status_code == 404
    assert (await client.delete(f"{URL}/{created['id']}")).status_code == 404


async def test_validation(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    assert (await client.post(URL, json={"name": ""})).status_code == 422
    assert (await client.post(URL, json={"name": "x" * 81})).status_code == 422
    assert (await client.post(URL, json={"name": "A", "visibility": "secret"})).status_code == 422
    created = await new_collection(client)
    assert (await client.patch(f"{URL}/{created['id']}", json={"name": None})).status_code == 422


async def test_requires_login_for_changes(client: AsyncClient, db: Database, app: Any) -> None:
    app.state.session_backend = _Anonymous()
    assert (await client.get(URL)).status_code == 401
    assert (await client.post(URL, json={"name": "A"})).status_code == 401


async def test_items_keep_the_order_sent_and_reorder(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await logged_in(db, login_as)
    first = await trail_factory(db, slug="primul", name="Primul")
    second = await trail_factory(db, slug="al-doilea", name="Al doilea")
    plan_id = await plan_row(db, user)
    created = await new_collection(client)

    response = await put_items(
        client,
        created["id"],
        [("trail", first["_id"]), ("plan", plan_id), ("trail", second["_id"])],
    )
    assert response.status_code == 200
    assert response.json()["item_count"] == 3
    read = (await client.get(f"{URL}/{created['id']}")).json()
    assert [(i["type"], i["position"]) for i in read["items"]] == [
        ("trail", 0),
        ("plan", 1),
        ("trail", 2),
    ]
    assert read["items"][0]["trail"]["name"] == "Primul"
    assert read["items"][1]["plan"]["id"] == str(plan_id)
    assert read["owner"]["display_name"] == "Ana Pop"
    assert "email" not in read["owner"]

    await put_items(client, created["id"], [("trail", second["_id"]), ("trail", first["_id"])])
    read = (await client.get(f"{URL}/{created['id']}")).json()
    assert [i["trail"]["name"] for i in read["items"]] == ["Al doilea", "Primul"]

    await put_items(client, created["id"], [])
    assert (await client.get(f"{URL}/{created['id']}")).json()["items"] == []


async def test_list_says_which_collections_hold_an_item(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    trail = await trail_factory(db)
    with_trail = await new_collection(client, name="Cu traseu")
    without = await new_collection(client, name="Fără traseu")
    await put_items(client, with_trail["id"], [("trail", trail["_id"])])
    plain = (await client.get(URL)).json()["items"]
    assert all(c["contains"] is None for c in plain)
    asked = (
        await client.get(URL, params={"contains_type": "trail", "contains_id": str(trail["_id"])})
    ).json()["items"]
    assert {c["id"]: c["contains"] for c in asked} == {with_trail["id"]: True, without["id"]: False}


async def test_repeated_item_keeps_its_first_place(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    trail = await trail_factory(db)
    created = await new_collection(client)
    response = await put_items(
        client, created["id"], [("trail", trail["_id"]), ("trail", trail["_id"])]
    )
    assert response.json()["item_count"] == 1


async def test_unknown_item_is_422(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    created = await new_collection(client)
    missing = uuid.uuid4()
    response = await put_items(client, created["id"], [("trail", missing)])
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "collection_item_not_found"
    assert response.json()["error"]["details"]["id"] == str(missing)


async def test_private_plan_of_someone_else_cannot_be_added(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    other = await user_factory(db)
    private_plan = await plan_row(db, other)
    link_plan = await plan_row(db, other, "link")
    await logged_in(db, login_as)
    created = await new_collection(client)
    refused = await put_items(client, created["id"], [("plan", private_plan)])
    assert refused.status_code == 422
    allowed = await put_items(client, created["id"], [("plan", link_plan)])
    assert allowed.status_code == 200


async def test_too_many_items_is_422(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    created = await new_collection(client)
    items = [("trail", uuid.uuid4()) for _ in range(201)]
    assert (await put_items(client, created["id"], items)).status_code == 422


async def test_collection_limit(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    await db[COLLECTIONS].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_id": user["_id"],
                "name": f"C{index}",
                "description": None,
                "visibility": "private",
                "items": [],
                "created_at": stamp,
                "updated_at": stamp,
            }
            for index in range(MAX_COLLECTIONS)
        ]
    )
    response = await client.post(URL, json={"name": "Una în plus"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "collection_limit_reached"


async def test_visibility_rules(
    client: AsyncClient, db: Database, login_as: LoginAs, app: Any
) -> None:
    await logged_in(db, login_as)
    private = await new_collection(client)
    shared = await new_collection(client, name="Cu link", visibility="link")
    public = await new_collection(client, name="Publică", visibility="public")

    await login_as(await user_factory(db))
    assert (await client.get(f"{URL}/{private['id']}")).status_code == 404
    assert (await client.get(f"{URL}/{shared['id']}")).status_code == 200
    assert (await client.get(f"{URL}/{public['id']}")).status_code == 200
    assert (await client.get(URL)).json()["items"] == []
    assert (await client.patch(f"{URL}/{public['id']}", json={"name": "X"})).status_code == 404
    assert (await client.delete(f"{URL}/{public['id']}")).status_code == 404
    assert (await put_items(client, public["id"], [])).status_code == 404

    app.state.session_backend = _Anonymous()
    assert (await client.get(f"{URL}/{private['id']}")).status_code == 404
    assert (await client.get(f"{URL}/{public['id']}")).status_code == 200


async def test_private_plan_in_public_collection_is_only_for_its_owner(
    client: AsyncClient, db: Database, login_as: LoginAs, app: Any
) -> None:
    owner = await logged_in(db, login_as)
    trail = await trail_factory(db, name="Traseu public")
    plan_id = await plan_row(db, owner)
    created = await new_collection(client, visibility="public")
    await put_items(client, created["id"], [("trail", trail["_id"]), ("plan", plan_id)])

    own_view = (await client.get(f"{URL}/{created['id']}")).json()
    assert [i["type"] for i in own_view["items"]] == ["trail", "plan"]

    await login_as(await user_factory(db))
    other_view = (await client.get(f"{URL}/{created['id']}")).json()
    assert [i["type"] for i in other_view["items"]] == ["trail"]

    app.state.session_backend = _Anonymous()
    anonymous_view = (await client.get(f"{URL}/{created['id']}")).json()
    assert [i["type"] for i in anonymous_view["items"]] == ["trail"]

    # A plan that is shared by link later shows up for others too.
    await db[PLANS].update_one({"_id": plan_id}, {"$set": {"visibility": "link"}})
    assert len((await client.get(f"{URL}/{created['id']}")).json()["items"]) == 2


async def test_pagination(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    ids = [uuid.uuid4() for _ in range(3)]
    await db[COLLECTIONS].insert_many(
        [
            {
                "_id": collection_id,
                "user_id": user["_id"],
                "name": f"C{index}",
                "description": None,
                "visibility": "private",
                "items": [],
                "created_at": datetime(2026, 5, 1, 10, index, tzinfo=UTC),
                "updated_at": datetime(2026, 5, 1, 10, index, tzinfo=UTC),
            }
            for index, collection_id in enumerate(ids)
        ]
    )
    first = (await client.get(URL, params={"limit": 2})).json()
    assert [c["id"] for c in first["items"]] == [str(ids[2]), str(ids[1])]
    second = (await client.get(URL, params={"limit": 2, "cursor": first["next_cursor"]})).json()
    assert [c["id"] for c in second["items"]] == [str(ids[0])]
    assert second["next_cursor"] is None
    assert (await client.get(URL, params={"cursor": "nu-e-cursor"})).status_code == 422


async def test_export_and_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    other = await user_factory(db)
    trail = await trail_factory(db)
    created = await new_collection(client)
    await put_items(client, created["id"], [("trail", trail["_id"])])
    await db[COLLECTIONS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": other["_id"],
            "name": "Altcineva",
            "description": None,
            "visibility": "private",
            "items": [],
            "created_at": datetime(2026, 5, 1, tzinfo=UTC),
            "updated_at": datetime(2026, 5, 1, tzinfo=UTC),
        }
    )

    exported = await export_user_data(db, user["_id"])
    assert len(exported["collections"]) == 1
    assert exported["collections"][0]["items"] == [
        {"type": "trail", "id": str(trail["_id"]), "position": 0}
    ]

    await delete_user_data(db, user["_id"])
    assert await db[COLLECTIONS].count_documents({"user_id": user["_id"]}) == 0
    assert await db[COLLECTIONS].count_documents({"user_id": other["_id"]}) == 1
