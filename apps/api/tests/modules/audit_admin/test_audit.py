"""Admin audit API: filters, pagination, access, CSV export."""

import csv
import io
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.audit import forget_actor
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser
from montaro_api.modules.audit_admin import service
from montaro_api.modules.audit_admin.service import Filters, _cell, build_query
from tests.factories import user_factory

Login = Callable[..., Awaitable[CurrentUser]]
AUDIT = "/api/v1/admin/audit"
EXPORT = f"{AUDIT}/export.csv"
BASE = datetime(2026, 6, 1, 12, tzinfo=UTC)


async def admin(db: Database, login_as: Login) -> Document:
    user = await user_factory(db, email="admin@exemplu.ro", display_name="Admin")
    await login_as(user, roles=["admin"])
    return user


async def entry(db: Database, minutes: int, **fields: Any) -> Document:
    doc = m.new_document(
        m.AUDIT_LOG,
        **{
            "actor_id": None,
            "action": "roles.replace",
            "target_type": "user",
            "target_id": "t1",
            "before": None,
            "after": None,
            "ip_prefix": "10.0.0.0/24",
            "created_at": BASE + timedelta(minutes=minutes),
            **fields,
        },
    )
    await db[m.AUDIT_LOG].insert_one(doc)
    return doc


def ids(response: Any) -> list[str]:
    return [item["id"] for item in response.json()["items"]]


# --- pure -----------------------------------------------------------------------------------


def test_query_has_only_the_given_filters() -> None:
    assert build_query(Filters()) == {}
    actor = uuid.uuid4()
    since, until = BASE, BASE + timedelta(days=1)
    assert build_query(Filters(actor, "a.b", "user", "9", since, until)) == {
        "actor_id": actor,
        "action": "a.b",
        "target_type": "user",
        "target_id": "9",
        "created_at": {"$gte": since, "$lte": until},
    }


def test_inverted_range_is_a_validation_error() -> None:
    with pytest.raises(AppError) as error:
        build_query(Filters(since=BASE + timedelta(days=1), until=BASE))
    assert error.value.code == "validation_error"


@pytest.mark.parametrize("text", ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"])
def test_csv_cells_never_start_a_formula(text: str) -> None:
    assert _cell(text) == f"'{text}"


def test_csv_cell_keeps_normal_text_and_serialises_dicts() -> None:
    assert _cell(None) == ""
    assert _cell("ținută") == "ținută"
    assert _cell({"b": 1, "a": "ă"}) == '{"a": "ă", "b": 1}'


# --- API ------------------------------------------------------------------------------------


async def test_only_admin_can_read(client: AsyncClient, db: Database, login_as: Login) -> None:
    await entry(db, 0)
    assert (await client.get(AUDIT)).status_code == 401
    assert (await client.get(EXPORT)).status_code == 401
    for roles in ([], ["moderator"], ["editor"], ["park_admin"]):
        await login_as(await user_factory(db), roles=roles or None)
        assert (await client.get(AUDIT)).status_code == 403, roles
        assert (await client.get(EXPORT)).status_code == 403, roles


async def test_entries_are_newest_first_with_the_documented_shape(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    boss = await admin(db, login_as)
    old = await entry(db, 0, actor_id=boss["_id"], before={"roles": []}, after={"roles": ["x"]})
    new = await entry(db, 5, actor_id=None, action="alerts.create", target_id=None)

    response = await client.get(AUDIT)
    assert response.status_code == 200
    body = response.json()
    assert [i["id"] for i in body["items"]] == [str(new["_id"]), str(old["_id"])]
    assert body["next_cursor"] is None
    first, second = body["items"]
    assert set(first) == {
        "id", "actor", "action", "target_type", "target_id",
        "before", "after", "ip_prefix", "created_at",
    }  # fmt: skip
    assert first["actor"] is None
    assert first["target_id"] is None
    assert second["actor"] == {"id": str(boss["_id"]), "display_name": "Admin"}
    assert second["before"] == {"roles": []}
    assert second["after"] == {"roles": ["x"]}
    assert second["ip_prefix"] == "10.0.0.0/24"


async def test_filters(client: AsyncClient, db: Database, login_as: Login) -> None:
    boss = await admin(db, login_as)
    other = await user_factory(db, display_name="Alt")
    a = await entry(db, 0, actor_id=boss["_id"], action="roles.replace", target_id="1")
    b = await entry(db, 10, actor_id=other["_id"], action="alerts.create", target_type="alert")
    c = await entry(db, 20, actor_id=boss["_id"], action="alerts.create", target_type="alert")

    def got(params: dict[str, Any]) -> Any:
        return client.get(AUDIT, params=params)

    assert ids(await got({"actor_id": str(other["_id"])})) == [str(b["_id"])]
    assert ids(await got({"action": "alerts.create"})) == [str(c["_id"]), str(b["_id"])]
    assert ids(await got({"target_type": "alert"})) == [str(c["_id"]), str(b["_id"])]
    assert ids(await got({"target_type": "user", "target_id": "1"})) == [str(a["_id"])]
    window = {
        "from": (BASE + timedelta(minutes=5)).isoformat(),
        "to": (BASE + timedelta(minutes=15)).isoformat(),
    }
    assert ids(await got(window)) == [str(b["_id"])]
    both = await got({"actor_id": str(boss["_id"]), "action": "alerts.create"})
    assert ids(both) == [str(c["_id"])]
    assert ids(await got({"action": "nothing"})) == []


async def test_range_ends_are_inclusive_and_inverted_range_is_422(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    a = await entry(db, 0)
    b = await entry(db, 10)
    exact = {"from": BASE.isoformat(), "to": (BASE + timedelta(minutes=10)).isoformat()}
    assert set(ids(await client.get(AUDIT, params=exact))) == {str(a["_id"]), str(b["_id"])}
    inverted = await client.get(AUDIT, params={"from": exact["to"], "to": exact["from"]})
    assert inverted.status_code == 422
    assert (await client.get(AUDIT, params={"actor_id": "nope"})).status_code == 422


async def test_pagination_covers_every_entry_once_even_with_equal_dates(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    created = [await entry(db, i // 2) for i in range(7)]  # pairs share a timestamp
    seen: list[str] = []
    cursor = None
    pages = 0
    while True:
        params: dict[str, Any] = {"limit": 3}
        if cursor:
            params["cursor"] = cursor
        body = (await client.get(AUDIT, params=params)).json()
        seen += [i["id"] for i in body["items"]]
        pages += 1
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert pages == 3
    assert sorted(seen) == sorted(str(c["_id"]) for c in created)
    assert len(set(seen)) == 7
    assert (await client.get(AUDIT, params={"cursor": "garbage"})).status_code == 422


async def test_pagination_keeps_the_filters(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    for i in range(4):
        await entry(db, i, action="a.one")
        await entry(db, i, action="b.two")
    first = (await client.get(AUDIT, params={"action": "a.one", "limit": 3})).json()
    second = (
        await client.get(
            AUDIT, params={"action": "a.one", "limit": 3, "cursor": first["next_cursor"]}
        )
    ).json()
    assert len(first["items"]) == 3
    assert len(second["items"]) == 1
    assert {i["action"] for i in first["items"] + second["items"]} == {"a.one"}
    assert second["next_cursor"] is None


async def test_forgotten_actor_shows_as_null(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    gone = await user_factory(db, display_name="Plecat")
    await entry(db, 0, actor_id=gone["_id"])
    await forget_actor(db, gone["_id"])
    assert (await client.get(AUDIT)).json()["items"][0]["actor"] is None


async def test_the_api_offers_no_way_to_change_entries(
    client: AsyncClient, db: Database, login_as: Login
) -> None:
    await admin(db, login_as)
    doc = await entry(db, 0)
    for method in ("put", "patch", "delete", "post"):
        for url in (AUDIT, f"{AUDIT}/{doc['_id']}"):
            response = await getattr(client, method)(url)
            assert response.status_code in (404, 405, 403, 401, 422), (method, url)
    assert await db[m.AUDIT_LOG].count_documents({}) == 1


# --- CSV ------------------------------------------------------------------------------------


def rows(response: Any) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(response.text)))


async def test_csv_respects_the_filters(client: AsyncClient, db: Database, login_as: Login) -> None:
    boss = await admin(db, login_as)
    await entry(db, 0, action="roles.replace", actor_id=boss["_id"], after={"roles": ["admin"]})
    await entry(db, 10, action="alerts.create", target_type="alert", target_id="x")

    response = await client.get(EXPORT, params={"action": "roles.replace"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    exported = rows(response)
    assert len(exported) == 1
    row = exported[0]
    assert list(row) == list(service.CSV_COLUMNS)
    assert row["actor"] == "Admin"
    assert row["actor_id"] == str(boss["_id"])
    assert row["after"] == '{"roles": ["admin"]}'
    assert row["before"] == ""

    everything = rows(await client.get(EXPORT))
    assert [r["action"] for r in everything] == ["alerts.create", "roles.replace"]  # newest first


async def test_csv_neutralises_formulas(client: AsyncClient, db: Database, login_as: Login) -> None:
    await admin(db, login_as)
    await entry(db, 0, action="=HYPERLINK(1)", target_id="@x")
    row = rows(await client.get(EXPORT))[0]
    assert row["action"] == "'=HYPERLINK(1)"
    assert row["target_id"] == "'@x"


async def test_csv_limit(
    client: AsyncClient, db: Database, login_as: Login, monkeypatch: pytest.MonkeyPatch
) -> None:
    await admin(db, login_as)
    monkeypatch.setattr(service, "EXPORT_LIMIT", 3)
    for i in range(4):
        await entry(db, i, action="x.y" if i < 3 else "z.w")
    over = await client.get(EXPORT)
    assert over.status_code == 422
    assert over.json()["error"]["code"] == "export_too_large"
    assert len(rows(await client.get(EXPORT, params={"action": "x.y"}))) == 3  # exactly the limit
