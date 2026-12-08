"""Avalanche bulletins: admin validation and audit, and the public bulletins of a trail."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import area_factory, trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

ADMIN_URL = "/api/v1/admin/avalanche-bulletins"
LoginAs = Any


def payload(area_ids: list[Any], **overrides: Any) -> dict[str, Any]:
    now = datetime.now(UTC)
    base: dict[str, Any] = {
        "valid_from": (now - timedelta(hours=1)).isoformat(),
        "valid_until": (now + timedelta(days=1)).isoformat(),
        "level_below": 2,
        "level_above": 3,
        "elevation_threshold_m": 1800,
        "source_name": "ANM",
        "source_url": "https://www.meteoromania.ro/buletin",
        "published_at": (now - timedelta(hours=2)).isoformat(),
        "note_ro": "Strat de zăpadă instabil pe versanții nordici.",
        "note_en": "Unstable snowpack on northern slopes.",
        "area_ids": [str(a) for a in area_ids],
    }
    return {**base, **overrides}


async def as_editor(db: Database, login_as: LoginAs) -> Document:
    user: Document = await user_factory(db)
    await login_as(user, roles=["editor"])
    return user


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def make_area(db: Database, name: str = "Munții Bucegi") -> Document:
    area: Document = await area_factory(db, kind="massif", name=name)
    return area


async def link(db: Database, trail: Document, *areas: Document) -> None:
    for area in areas:
        await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": area["_id"]})


async def make_bulletin(client: AsyncClient, area: Document, **overrides: Any) -> dict[str, Any]:
    response = await client.post(ADMIN_URL, json=payload([area["_id"]], **overrides))
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


# --- admin: roles and validation -------------------------------------------------------------


async def test_anonymous_and_plain_users_are_refused(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await make_area(db)
    assert (await client.post(ADMIN_URL, json=payload([area["_id"]]))).status_code == 401
    assert (await client.get(ADMIN_URL)).status_code == 401
    await login_as(await user_factory(db))
    response = await client.post(ADMIN_URL, json=payload([area["_id"]]))
    assert (response.status_code, await code(response)) == (403, "forbidden")
    assert (await client.get(ADMIN_URL)).status_code == 403


@pytest.mark.parametrize(
    ("name", "url"),
    [
        (None, None),
        ("ANM", None),
        (None, "https://anm.example/b"),
        (" ", "https://anm.example/b"),
        ("ANM", "http://anm.example/b"),
        ("ANM", "https://"),
        ("ANM", "ftp://anm.example"),
        ("ANM", "javascript:alert(1)"),
    ],
)
async def test_a_bulletin_without_an_https_source_is_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs, name: Any, url: Any
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    response = await client.post(
        ADMIN_URL, json=payload([area["_id"]], source_name=name, source_url=url)
    )
    assert (response.status_code, await code(response)) == (422, "source_required")
    assert await db[m.AUDIT_LOG].count_documents({}) == 0


async def test_source_keys_missing_from_the_body_are_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    body = payload([area["_id"]])
    del body["source_name"], body["source_url"]
    response = await client.post(ADMIN_URL, json=body)
    assert (response.status_code, await code(response)) == (422, "source_required")


@pytest.mark.parametrize(
    "period",
    [
        {"valid_from": None},
        {"valid_until": None},
        {"valid_from": None, "valid_until": None},
        {"valid_until": "2020-01-01T00:00:00Z", "valid_from": "2020-01-01T00:00:00Z"},
        {"valid_until": "2019-12-31T00:00:00Z", "valid_from": "2020-01-01T00:00:00Z"},
    ],
)
async def test_period_is_required_and_ordered(
    client: AsyncClient, db: Database, login_as: LoginAs, period: dict[str, Any]
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    response = await client.post(ADMIN_URL, json=payload([area["_id"]], **period))
    assert (response.status_code, await code(response)) == (422, "invalid_validity")


async def test_published_in_the_future(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    future = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    response = await client.post(ADMIN_URL, json=payload([area["_id"]], published_at=future))
    assert (response.status_code, await code(response)) == (422, "invalid_published_at")


@pytest.mark.parametrize(
    "fields",
    [
        {"level_below": 0},
        {"level_above": 6},
        {"level_below": "high"},
        {"elevation_threshold_m": 0},
        {"elevation_threshold_m": 9000},
        {"area_ids": []},
    ],
)
async def test_levels_threshold_and_areas_are_validated(
    client: AsyncClient, db: Database, login_as: LoginAs, fields: dict[str, Any]
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    body = {**payload([area["_id"]]), **fields}
    response = await client.post(ADMIN_URL, json=body)
    assert (response.status_code, await code(response)) == (422, "validation_error")


async def test_unknown_area(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    response = await client.post(ADMIN_URL, json=payload([uuid.uuid4()]))
    assert (response.status_code, await code(response)) == (422, "unknown_area")


# --- admin: create, update, list and audit ---------------------------------------------------


async def test_create_is_saved_and_audited(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_editor(db, login_as)
    area = await make_area(db)
    created = await make_bulletin(client, area)
    assert created["level_below"] == 2
    assert created["level_above"] == 3
    assert created["active"] is True
    assert created["areas"] == [{"id": str(area["_id"]), "name": "Munții Bucegi", "kind": "massif"}]
    stored = await db["avalanche_bulletins"].find_one({"_id": uuid.UUID(created["id"])})
    assert stored is not None
    assert stored["created_by"] == user["_id"]
    entries = [e async for e in db[m.AUDIT_LOG].find({"action": "avalanche_bulletin.create"})]
    assert len(entries) == 1
    assert entries[0]["actor_id"] == user["_id"]
    assert entries[0]["target_type"] == "avalanche_bulletin"
    assert entries[0]["target_id"] == created["id"]
    assert entries[0]["before"] is None
    assert entries[0]["after"]["source_url"] == "https://www.meteoromania.ro/buletin"
    assert entries[0]["after"]["area_ids"] == [str(area["_id"])]


async def test_an_admin_may_create_too(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login_as(await user_factory(db), roles=["admin"])
    area = await make_area(db)
    await make_bulletin(client, area)


async def test_patch_updates_and_audits_before_and_after(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    created = await make_bulletin(client, area)
    response = await client.patch(
        f"{ADMIN_URL}/{created['id']}", json={"level_above": 4, "note_ro": None}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["level_above"], body["level_below"]) == (4, 2)  # untouched fields stay
    assert body["note_ro"] is None
    assert body["note_en"] == "Unstable snowpack on northern slopes."
    entry = await db[m.AUDIT_LOG].find_one({"action": "avalanche_bulletin.update"})
    assert entry is not None
    assert entry["before"]["level_above"] == 3
    assert entry["after"]["level_above"] == 4
    assert entry["target_id"] == created["id"]


async def test_patch_is_validated_like_create(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    created = await make_bulletin(client, area)
    url = f"{ADMIN_URL}/{created['id']}"
    response = await client.patch(url, json={"source_url": "http://x.example"})
    assert (response.status_code, await code(response)) == (422, "source_required")
    response = await client.patch(url, json={"source_name": None})
    assert (response.status_code, await code(response)) == (422, "source_required")
    response = await client.patch(url, json={"valid_until": "2000-01-01T00:00:00Z"})
    assert (response.status_code, await code(response)) == (422, "invalid_validity")
    response = await client.patch(url, json={"area_ids": [str(uuid.uuid4())]})
    assert (response.status_code, await code(response)) == (422, "unknown_area")
    response = await client.patch(url, json={"level_below": None})
    assert (response.status_code, await code(response)) == (422, "validation_error")
    assert await db[m.AUDIT_LOG].count_documents({"action": "avalanche_bulletin.update"}) == 0


async def test_patch_of_a_missing_bulletin(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    response = await client.patch(f"{ADMIN_URL}/{uuid.uuid4()}", json={"level_above": 4})
    assert (response.status_code, await code(response)) == (404, "not_found")


async def test_list_is_paginated_and_marks_active_ones(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    now = datetime.now(UTC)
    for days in (0, 3, 6):
        await make_bulletin(
            client,
            area,
            valid_from=(now - timedelta(days=days + 1)).isoformat(),
            valid_until=(now - timedelta(days=days) + timedelta(hours=1)).isoformat(),
        )
    first = (await client.get(ADMIN_URL, params={"limit": 2})).json()
    assert len(first["items"]) == 2
    assert first["next_cursor"] is not None
    assert first["items"][0]["active"] is True
    assert first["items"][1]["active"] is False
    second = (
        await client.get(ADMIN_URL, params={"limit": 2, "cursor": first["next_cursor"]})
    ).json()
    assert len(second["items"]) == 1
    assert second["next_cursor"] is None
    ids = [item["id"] for item in first["items"] + second["items"]]
    assert len(set(ids)) == 3


# --- public: the bulletins of a trail --------------------------------------------------------


def trail_url(slug: str) -> str:
    return f"/api/v1/trails/{slug}/avalanche"


async def test_only_active_bulletins_for_the_areas_of_the_trail(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    bucegi = await make_area(db)
    county = await area_factory(db, kind="county", name="Prahova")
    other = await make_area(db, "Munții Făgăraș")
    trail = await trail_factory(db)
    await link(db, trail, bucegi, county)
    now = datetime.now(UTC)

    await make_bulletin(client, bucegi, level_below=1, level_above=2, source_name="ANM Bucegi")
    await make_bulletin(client, county, level_below=2, level_above=2, source_name="ANM Prahova")
    await make_bulletin(client, other, source_name="ANM Făgăraș")
    await make_bulletin(  # expired
        client,
        bucegi,
        source_name="Vechi",
        valid_from=(now - timedelta(days=3)).isoformat(),
        valid_until=(now - timedelta(days=1)).isoformat(),
    )
    await make_bulletin(  # not started yet
        client,
        bucegi,
        source_name="Viitor",
        valid_from=(now + timedelta(days=1)).isoformat(),
        valid_until=(now + timedelta(days=2)).isoformat(),
    )

    response = await client.get(trail_url(trail["slug"]))  # public: no login needed
    assert response.status_code == 200
    items = response.json()["items"]
    assert sorted(item["source_name"] for item in items) == ["ANM Bucegi", "ANM Prahova"]
    first = next(item for item in items if item["source_name"] == "ANM Bucegi")
    assert set(first) == {
        "level_below",
        "level_above",
        "elevation_threshold_m",
        "valid_from",
        "valid_until",
        "source_name",
        "source_url",
        "published_at",
        "note",
    }
    assert (first["level_below"], first["level_above"], first["elevation_threshold_m"]) == (
        1,
        2,
        1800,
    )
    assert first["note"] == "Strat de zăpadă instabil pe versanții nordici."


async def test_note_follows_the_language(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    area = await make_area(db)
    trail = await trail_factory(db)
    await link(db, trail, area)
    created = await make_bulletin(client, area)
    url = trail_url(trail["slug"])
    en = (await client.get(url, headers={"Accept-Language": "en"})).json()["items"][0]
    assert en["note"] == "Unstable snowpack on northern slopes."
    # The page language wins over the browser's header.
    en = (await client.get(url, params={"locale": "en"})).json()["items"][0]
    assert en["note"] == "Unstable snowpack on northern slopes."
    ro = (await client.get(url, params={"locale": "ro"}, headers={"Accept-Language": "en"})).json()[
        "items"
    ][0]
    assert ro["note"] == "Strat de zăpadă instabil pe versanții nordici."
    assert (await client.get(url, params={"locale": "fr"})).status_code == 422
    await client.patch(f"{ADMIN_URL}/{created['id']}", json={"note_en": None})
    en = (await client.get(url, headers={"Accept-Language": "en"})).json()["items"][0]
    assert en["note"] == "Strat de zăpadă instabil pe versanții nordici."
    await client.patch(f"{ADMIN_URL}/{created['id']}", json={"note_ro": None})
    ro = (await client.get(url)).json()["items"][0]
    assert ro["note"] is None


async def test_no_bulletin_is_an_empty_list_not_an_error(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db)
    response = await client.get(trail_url(trail["slug"]))
    assert (response.status_code, response.json()) == (200, {"items": []})
    await link(db, trail, await make_area(db))
    response = await client.get(trail_url(trail["slug"]))
    assert response.json() == {"items": []}


async def test_unknown_trail(client: AsyncClient, db: Database) -> None:
    response = await client.get(trail_url("nu-exista"))
    assert (response.status_code, await code(response)) == (404, "not_found")
