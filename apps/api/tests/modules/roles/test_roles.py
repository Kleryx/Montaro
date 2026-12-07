"""Admin API: listing users and replacing roles."""

import uuid
from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from tests.factories import area_factory, poi_factory, user_factory

from .conftest import Login, admin, audit_roles, roles_in_db

USERS = "/api/v1/admin/users"


def grants(*items: Any) -> dict[str, Any]:
    return {"roles": [{"role": r, "scope": s} if not isinstance(r, dict) else r for r, s in items]}


def put(client: AsyncClient, user: Document, body: dict[str, Any]) -> Any:
    return client.put(f"{USERS}/{user['_id']}/roles", json=body)


async def test_only_admin_can_list_and_change(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    target = await user_factory(db)
    assert (await client.get(USERS)).status_code == 401
    assert (await put(client, target, grants())).status_code == 401
    for roles in ([], ["moderator"], ["editor"], ["park_admin"]):
        await login_as(await user_factory(db), roles=roles or None)
        assert (await client.get(USERS)).status_code == 403, roles
        assert (await put(client, target, grants(("admin", None)))).status_code == 403, roles
    assert await roles_in_db(db, target["_id"]) == []  # nobody promoted themselves or others


async def test_nobody_can_grant_themselves_a_role(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    user = await user_factory(db)
    await login_as(user, roles=["moderator"])
    assert (await put(client, user, grants(("admin", None)))).status_code == 403
    assert await roles_in_db(db, user["_id"]) == [("moderator", None, None)]


async def test_list_shape_and_banned_until(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    area = await area_factory(db)
    banned = m.now() + timedelta(days=7)
    ana = await user_factory(
        db, email="ana@exemplu.ro", display_name="Ana Pop", banned_until=banned
    )
    await db[m.USER_ROLES].insert_one(
        m.new_document(
            m.USER_ROLES,
            user_id=ana["_id"],
            role="park_admin",
            scope_type="area",
            scope_id=area["_id"],
        )
    )
    response = await client.get(USERS, params={"q": "ana@"})
    assert response.status_code == 200
    body = response.json()
    assert body["next_cursor"] is None
    [item] = body["items"]
    assert set(item) == {"id", "email", "display_name", "created_at", "roles", "banned_until"}
    assert item["id"] == str(ana["_id"])
    assert item["roles"] == [
        {"role": "park_admin", "scope": {"type": "area", "id": str(area["_id"])}}
    ]
    assert item["banned_until"].startswith(banned.strftime("%Y-%m-%dT%H:%M"))


async def test_search_by_email_or_name_ignores_case_and_special_characters(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    await user_factory(db, email="maria.ionescu@exemplu.ro", display_name="Maria")
    await user_factory(db, email="x@exemplu.ro", display_name="Ion Popescu")
    await user_factory(db, email="plus+tag@exemplu.ro", display_name="Altcineva")
    await user_factory(db, email="gone@exemplu.ro", display_name="Ion Șters", deleted_at=m.now())

    async def emails(q: str) -> list[str]:
        items = (await client.get(USERS, params={"q": q})).json()["items"]
        return sorted(i["email"] for i in items)

    assert await emails("IONESCU") == ["maria.ionescu@exemplu.ro"]
    assert await emails("ion pop") == ["x@exemplu.ro"]
    assert await emails("ion") == [
        "maria.ionescu@exemplu.ro",
        "x@exemplu.ro",
    ]  # not the deleted one
    assert await emails("plus+tag") == ["plus+tag@exemplu.ro"]
    assert await emails(".*") == []  # a pattern, not a regular expression
    assert len(await emails("")) == 4  # the admin and the three live users


async def test_list_paginates_newest_first(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    for i in range(6):
        await user_factory(db, email=f"u{i}@exemplu.ro")
    seen: list[str] = []
    params: dict[str, Any] = {"limit": 3}
    for _ in range(4):
        page = (await client.get(USERS, params=params)).json()
        seen += [i["email"] for i in page["items"]]
        if not page["next_cursor"]:
            break
        params["cursor"] = page["next_cursor"]
    assert len(seen) == 7
    assert len(set(seen)) == 7
    assert (await client.get(USERS, params={"cursor": "bad"})).status_code == 422


async def test_put_replaces_roles_and_returns_the_user(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    area, poi = await area_factory(db), await poi_factory(db)
    target = await user_factory(db)
    response = await put(
        client,
        target,
        grants(
            ("moderator", None),
            ("park_admin", {"type": "area", "id": str(area["_id"])}),
            ("hut_keeper", {"type": "poi", "id": str(poi["_id"])}),
            ("guide", None),
            ("editor", None),
        ),
    )
    assert response.status_code == 200
    assert response.json()["id"] == str(target["_id"])
    assert sorted(r["role"] for r in response.json()["roles"]) == [
        "editor", "guide", "hut_keeper", "moderator", "park_admin",
    ]  # fmt: skip
    assert len(await roles_in_db(db, target["_id"])) == 5

    again = await put(client, target, grants(("guide", None), ("admin", None)))
    assert again.status_code == 200
    assert sorted(await roles_in_db(db, target["_id"]), key=str) == [
        ("admin", None, None),
        ("guide", None, None),
    ]
    cleared = await put(client, target, grants())
    assert cleared.json()["roles"] == []
    assert await roles_in_db(db, target["_id"]) == []


async def test_duplicates_are_ignored_and_unchanged_grants_keep_their_date(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    target = await user_factory(db)
    await put(client, target, grants(("editor", None), ("editor", None)))
    first = await db[m.USER_ROLES].find_one({"user_id": target["_id"]})
    assert first is not None
    await put(client, target, grants(("editor", None), ("guide", None)))
    kept = await db[m.USER_ROLES].find_one({"user_id": target["_id"], "role": "editor"})
    assert kept is not None
    assert kept["_id"] == first["_id"]
    assert kept["granted_at"] == first["granted_at"]
    assert await db[m.USER_ROLES].count_documents({"user_id": target["_id"]}) == 2


async def test_scope_rules_give_invalid_scope(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    area, poi = await area_factory(db), await poi_factory(db)
    target = await user_factory(db)
    area_scope = {"type": "area", "id": str(area["_id"])}
    poi_scope = {"type": "poi", "id": str(poi["_id"])}
    ghost = {"type": "area", "id": str(uuid.uuid4())}
    for role, scope in [
        ("park_admin", None),
        ("park_admin", poi_scope),
        ("park_admin", ghost),
        ("hut_keeper", None),
        ("hut_keeper", area_scope),
        ("hut_keeper", {"type": "poi", "id": str(uuid.uuid4())}),
        ("moderator", area_scope),
        ("admin", poi_scope),
    ]:
        response = await put(client, target, grants((role, scope)))
        assert response.status_code == 422, (role, scope)
        assert response.json()["error"]["code"] == "invalid_scope", (role, scope)
    assert await roles_in_db(db, target["_id"]) == []
    ok = await put(client, target, grants(("park_admin", area_scope), ("hut_keeper", poi_scope)))
    assert ok.status_code == 200


async def test_an_invalid_list_changes_nothing(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    target = await user_factory(db)
    await put(client, target, grants(("editor", None)))
    bad = await put(client, target, grants(("guide", None), ("park_admin", None)))
    assert bad.status_code == 422
    assert await roles_in_db(db, target["_id"]) == [("editor", None, None)]


async def test_an_admin_cannot_remove_their_own_admin_role(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    me = await admin(db, login_as)
    refused = await put(client, me, grants(("moderator", None)))
    assert (refused.status_code, refused.json()["error"]["code"]) == (
        422,
        "cannot_remove_own_admin",
    )
    assert await roles_in_db(db, me["_id"]) == [("admin", None, None)]
    keep = await put(client, me, grants(("admin", None), ("moderator", None)))
    assert keep.status_code == 200
    other = await user_factory(db)
    await put(client, other, grants(("admin", None)))
    assert (await put(client, other, grants())).status_code == 200  # another admin can be demoted


async def test_unknown_user_and_bad_bodies(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    missing = await client.put(f"{USERS}/{uuid.uuid4()}/roles", json=grants())
    assert missing.status_code == 404
    gone = await user_factory(db, deleted_at=m.now())
    assert (await put(client, gone, grants())).status_code == 404
    target = await user_factory(db)
    for body in (
        {"roles": [{"role": "superuser"}]},
        {"roles": [{"role": "editor", "scope": {"type": "region", "id": str(uuid.uuid4())}}]},
        {"roles": [{"role": "editor", "extra": 1}]},
        {},
    ):
        assert (await put(client, target, body)).status_code == 422


async def test_changes_are_audited_with_before_and_after(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    actor = await admin(db, login_as)
    area = await area_factory(db)
    target = await user_factory(db)
    await put(client, target, grants(("editor", None)))
    await put(
        client,
        target,
        grants(("editor", None), ("park_admin", {"type": "area", "id": str(area["_id"])})),
    )
    await put(
        client,
        target,
        grants(("editor", None), ("park_admin", {"type": "area", "id": str(area["_id"])})),
    )  # no change
    entries = await audit_roles(db)
    assert len(entries) == 2  # the unchanged request writes nothing
    first, second = entries
    assert first["actor_id"] == actor["_id"]
    assert (first["action"], first["target_type"], first["target_id"]) == (
        "roles.update", "user", str(target["_id"]),
    )  # fmt: skip
    assert first["before"] == {"roles": []}
    assert first["after"] == {"roles": [{"role": "editor", "scope": None}]}
    assert second["before"] == first["after"]
    assert second["after"]["roles"] == [
        {"role": "editor", "scope": None},
        {"role": "park_admin", "scope": {"type": "area", "id": str(area["_id"])}},
    ]
