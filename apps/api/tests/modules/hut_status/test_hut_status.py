"""Hut status: freshness, permissions, hut-only places, history and audit."""

from datetime import timedelta
from typing import Any

import pytest
from factories import poi_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.hut_status import service
from montaro_api.modules.hut_status.delete import delete_user_data
from montaro_api.modules.hut_status.schema import HUT_STATUS, HUT_STATUS_HISTORY

LoginAs = Any
BODY = {"status": "open", "water": "available", "note_ro": "Deschis până în octombrie.",
        "note_en": "Open until October."}  # fmt: skip


def url(poi: Document) -> str:
    return f"/api/v1/pois/{poi['_id']}/hut-status"


async def hut(db: Database, category: str = "alpine_hut") -> Document:
    return await poi_factory(db, category=category, name="Cabana Omu")


async def keeper(db: Database, login_as: LoginAs, poi: Document) -> Document:
    user = await user_factory(db)
    await login_as(user, roles=[("hut_keeper", "poi", poi["_id"])])
    return user


def error(response: Any) -> tuple[int, str]:
    return response.status_code, str(response.json()["error"]["code"])


async def test_unknown_without_declaration(client: AsyncClient, db: Database) -> None:
    poi = await hut(db)
    response = await client.get(url(poi))
    assert response.status_code == 200
    assert response.json() == {
        "status": "unknown", "water": "unknown", "note": None, "note_ro": None, "note_en": None,
        "updated_at": None, "stale": False,
    }  # fmt: skip


async def test_keeper_updates_and_reads(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    poi = await hut(db)
    user = await keeper(db, login_as, poi)
    response = await client.put(url(poi), json=BODY)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "open"
    ro = (await client.get(url(poi))).json()
    assert (ro["status"], ro["water"], ro["stale"]) == ("open", "available", False)
    assert ro["note"] == "Deschis până în octombrie."
    en = (await client.get(url(poi), headers={"Accept-Language": "en"})).json()
    assert en["note"] == "Open until October."
    stored = await db[HUT_STATUS].find_one({"_id": poi["_id"]})
    assert stored is not None and stored["updated_by"] == user["_id"]


async def test_history_and_audit(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    poi = await hut(db, "wilderness_hut")
    await keeper(db, login_as, poi)
    assert (await client.put(url(poi), json=BODY)).status_code == 200
    assert (await client.put(url(poi), json={**BODY, "status": "closed"})).status_code == 200
    assert await db[HUT_STATUS].count_documents({}) == 1
    assert await db[HUT_STATUS_HISTORY].count_documents({"poi_id": poi["_id"]}) == 2
    entries = [e async for e in db[m.AUDIT_LOG].find({"action": "hut_status.update"})]
    assert len(entries) == 2
    closed = next(e for e in entries if e["after"]["status"] == "closed")
    assert closed["before"]["status"] == "open"


async def test_stale_after_fifteen_days(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    poi = await hut(db)
    await keeper(db, login_as, poi)
    assert (await client.put(url(poi), json=BODY)).status_code == 200
    real_now = service.now
    monkeypatch.setattr(service, "now", lambda: real_now() + timedelta(days=14, hours=-1))
    assert (await client.get(url(poi))).json()["stale"] is False
    monkeypatch.setattr(service, "now", lambda: real_now() + timedelta(days=15))
    body = (await client.get(url(poi))).json()
    assert (body["status"], body["water"], body["note"], body["stale"]) == (
        "unknown", "unknown", None, True,
    )  # fmt: skip
    assert body["updated_at"] is not None


async def test_permissions(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    poi, other = await hut(db), await hut(db)
    assert error(await client.put(url(poi), json=BODY)) == (401, "unauthorized")
    await login_as(await user_factory(db))
    assert error(await client.put(url(poi), json=BODY)) == (403, "forbidden")
    await keeper(db, login_as, other)  # keeper of another hut
    assert error(await client.put(url(poi), json=BODY)) == (403, "forbidden")
    await login_as(await user_factory(db), roles=["moderator"])
    assert error(await client.put(url(poi), json=BODY)) == (403, "forbidden")
    await login_as(await user_factory(db), roles=["admin"])
    assert (await client.put(url(poi), json=BODY)).status_code == 200


async def test_only_huts(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    peak = await poi_factory(db, category="peak")
    await login_as(await user_factory(db), roles=["admin"])
    assert error(await client.put(url(peak), json=BODY)) == (422, "not_a_hut")
    assert (await client.get(url(peak))).status_code == 200  # reading is allowed: unknown


async def test_invalid_input(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    poi = await hut(db)
    await login_as(await user_factory(db), roles=["admin"])
    for bad in (
        {**BODY, "status": "maybe"},
        {**BODY, "water": "yes"},
        {**BODY, "note_ro": "x" * 501},
    ):
        assert (await client.put(url(poi), json=bad)).status_code == 422
    assert (await client.get("/api/v1/pois/not-an-id/hut-status")).status_code == 404


async def test_delete_user_data_keeps_status(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    poi = await hut(db)
    user = await keeper(db, login_as, poi)
    assert (await client.put(url(poi), json=BODY)).status_code == 200
    await delete_user_data(db, user["_id"])
    stored = await db[HUT_STATUS].find_one({"_id": poi["_id"]})
    assert stored is not None and stored["updated_by"] is None
    assert await db[HUT_STATUS_HISTORY].count_documents({"updated_by": None}) == 1
