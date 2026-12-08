"""Protected-area rules: public read per trail, source required, scopes and audit."""

from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from tests.factories import area_factory, trail_factory, user_factory

LoginAs = Any
SOURCE = "https://www.parcbucegi.ro/regulament"
BODY: dict[str, Any] = {
    "dogs": "leashed",
    "camping": "designated_only",
    "fires": "forbidden",
    "drones": "permit_required",
    "fee": "required",
    "fee_note": "10 lei pe zi",
    "other_ro": "Nu lăsa gunoaie.",
    "other_en": "Leave no trace.",
    "source_url": SOURCE,
    "verified_at": "2026-11-01T00:00:00Z",
}


def url(area: Any) -> str:
    return f"/api/v1/admin/areas/{area['_id']}/rules"


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def link(db: Database, trail: Any, area: Any) -> None:
    await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": area["_id"]})


async def as_role(db: Database, login_as: LoginAs, *roles: Any) -> None:
    await login_as(await user_factory(db), roles=list(roles))


async def test_roles(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    area = await area_factory(db)
    assert (await client.put(url(area), json=BODY)).status_code == 401
    await login_as(await user_factory(db))
    assert (await client.put(url(area), json=BODY)).status_code == 403
    assert (await client.get("/api/v1/admin/area-rules/areas")).status_code == 403


@pytest.mark.parametrize("role", ["editor", "admin"])
async def test_editors_and_admins_save_rules(
    client: AsyncClient, db: Database, login_as: LoginAs, role: str
) -> None:
    area = await area_factory(db)
    await as_role(db, login_as, role)
    response = await client.put(url(area), json=BODY)
    assert response.status_code == 200
    rules = response.json()["rules"]
    assert (rules["dogs"], rules["fires"], rules["source_url"]) == ("leashed", "forbidden", SOURCE)
    assert rules["verified_at"].startswith("2026-11-01")
    assert (await client.get(url(area))).json()["rules"]["fee_note"] == "10 lei pe zi"


@pytest.mark.parametrize("source", [None, "", "  ", "parcbucegi.ro", "http://parcbucegi.ro"])
async def test_rules_without_a_source_are_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs, source: str | None
) -> None:
    area = await area_factory(db)
    await as_role(db, login_as, "editor")
    response = await client.put(url(area), json={**BODY, "source_url": source})
    assert (response.status_code, await code(response)) == (422, "source_required")
    assert await db["area_rules"].count_documents({}) == 0
    assert await db[m.AUDIT_LOG].count_documents({}) == 0


async def test_verification_date_is_required_and_not_in_the_future(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db)
    await as_role(db, login_as, "editor")
    missing = await client.put(url(area), json={**BODY, "verified_at": None})
    assert (missing.status_code, await code(missing)) == (422, "verified_at_required")
    future = await client.put(url(area), json={**BODY, "verified_at": "2999-01-01T00:00:00Z"})
    assert (future.status_code, await code(future)) == (422, "invalid_verified_at")


async def test_unknown_values_are_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db)
    await as_role(db, login_as, "editor")
    assert (await client.put(url(area), json={**BODY, "dogs": "maybe"})).status_code == 422


async def test_only_protected_areas_have_rules(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    massif = await area_factory(db, kind="massif")
    await as_role(db, login_as, "editor")
    response = await client.put(url(massif), json=BODY)
    assert (response.status_code, await code(response)) == (404, "not_found")


async def test_park_admin_edits_only_their_own_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    mine, other = await area_factory(db), await area_factory(db, name="Parcul Piatra Craiului")
    await as_role(db, login_as, ("park_admin", "area", mine["_id"]))
    assert (await client.put(url(mine), json=BODY)).status_code == 200
    response = await client.put(url(other), json=BODY)
    assert (response.status_code, await code(response)) == (403, "forbidden")
    assert (await client.get(url(other))).status_code == 403
    listed = (await client.get("/api/v1/admin/area-rules/areas")).json()["items"]
    assert [(i["name"], i["has_rules"]) for i in listed] == [("Parcul Natural Bucegi", True)]
    assert await db["area_rules"].count_documents({"_id": other["_id"]}) == 0


async def test_editor_lists_every_protected_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await area_factory(db, name="Parcul Bucegi")
    await area_factory(db, name="Parcul Retezat")
    await area_factory(db, name="Masivul", kind="massif")
    await as_role(db, login_as, "editor")
    items = (await client.get("/api/v1/admin/area-rules/areas")).json()["items"]
    assert [i["name"] for i in items] == ["Parcul Bucegi", "Parcul Retezat"]
    assert not any(i["has_rules"] for i in items)


async def test_trail_shows_rules_and_unknown_where_missing(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    filled = await area_factory(db, name="Parcul Bucegi")
    empty = await area_factory(db, name="Parcul Retezat")
    massif = await area_factory(db, name="Masivul", kind="massif")
    for area in (filled, empty, massif):
        await link(db, trail, area)
    await as_role(db, login_as, "editor")
    await client.put(url(filled), json=BODY)
    # Public: no login needed.
    await login_as(await user_factory(db))
    response = await client.get(f"/api/v1/trails/{trail['slug']}/area-rules")
    assert response.status_code == 200
    by_name = {i["name"]: i["rules"] for i in response.json()["items"]}
    assert set(by_name) == {"Parcul Bucegi", "Parcul Retezat"}
    assert by_name["Parcul Bucegi"]["dogs"] == "leashed"
    assert by_name["Parcul Retezat"] == {
        "dogs": "unknown", "camping": "unknown", "fires": "unknown", "drones": "unknown",
        "fee": "unknown", "fee_note": None, "other_ro": None, "other_en": None,
        "source_url": None, "verified_at": None,
    }  # fmt: skip


async def test_trail_without_areas_and_missing_trail(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    ok = await client.get(f"/api/v1/trails/{trail['slug']}/area-rules")
    assert (ok.status_code, ok.json()) == (200, {"items": []})
    assert (await client.get("/api/v1/trails/nu-exista/area-rules")).status_code == 404


async def test_every_change_is_audited(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db)
    await as_role(db, login_as, "editor")
    await client.put(url(area), json=BODY)
    await client.put(url(area), json={**BODY, "dogs": "forbidden"})
    entries = [e async for e in db[m.AUDIT_LOG].find({"action": "area_rules.update"})]
    assert len(entries) == 2
    first, second = sorted(entries, key=lambda e: e["created_at"])
    assert first["target_id"] == str(area["_id"]) and first["before"] is None
    assert first["after"]["dogs"] == "leashed"
    assert (second["before"]["dogs"], second["after"]["dogs"]) == ("leashed", "forbidden")
