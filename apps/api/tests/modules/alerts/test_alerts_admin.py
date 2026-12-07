"""Admin endpoints: validation, roles, park admin scope and the audit log."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import AREA_GEOM, area_factory, trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database

from .conftest import ADMIN_URL, make_alert, payload, point

LoginAs = Any


async def as_editor(db: Database, login_as: LoginAs) -> None:
    await login_as(await user_factory(db), roles=["editor"])


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def test_anonymous_and_plain_users_are_refused(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    assert (await client.post(ADMIN_URL, json=payload())).status_code == 401
    await login_as(await user_factory(db))
    response = await client.post(ADMIN_URL, json=payload())
    assert (response.status_code, await code(response)) == (403, "forbidden")


@pytest.mark.parametrize(
    "source",
    [None, {}, {"name": "Salvamont"}, {"url": "https://x.example"}, {"name": " ", "url": "https://x.example"},
     {"name": "Salvamont", "url": "http://salvamont.example"}, {"name": "S", "url": "ftp://x"}],
)  # fmt: skip
async def test_source_is_required_and_https(
    client: AsyncClient, db: Database, login_as: LoginAs, source: Any
) -> None:
    await as_editor(db, login_as)
    response = await client.post(ADMIN_URL, json=payload(source=source))
    assert (response.status_code, await code(response)) == (422, "source_required")


async def test_published_in_the_future(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    future = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    response = await client.post(ADMIN_URL, json=payload(published_at=future))
    assert (response.status_code, await code(response)) == (422, "invalid_published_at")


@pytest.mark.parametrize("delta_hours", [0, -5])
async def test_valid_until_must_follow_valid_from(
    client: AsyncClient, db: Database, login_as: LoginAs, delta_hours: int
) -> None:
    await as_editor(db, login_as)
    start = datetime.now(UTC) - timedelta(hours=1)
    response = await client.post(
        ADMIN_URL,
        json=payload(
            valid_from=start.isoformat(),
            valid_until=(start + timedelta(hours=delta_hours)).isoformat(),
        ),
    )
    assert (response.status_code, await code(response)) == (422, "invalid_validity")


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "Point", "coordinates": []},
        {"type": "Polygon", "coordinates": [[[25.0, 45.0], [25.1, 45.1], [25.1, 45.0], [25.0, 45.1], [25.0, 45.0]]]},  # noqa: E501
        {"type": "LineString", "coordinates": [[25.0, 45.0]]},
        {"type": "GeometryCollection", "geometries": []},
        {"type": "Nonsense"},
        {"type": "Point", "coordinates": [25.0, 95.0]},
    ],
)  # fmt: skip
async def test_invalid_geometry(
    client: AsyncClient, db: Database, login_as: LoginAs, geometry: Any
) -> None:
    await as_editor(db, login_as)
    response = await client.post(ADMIN_URL, json=payload(geometry=geometry))
    assert (response.status_code, await code(response)) == (422, "invalid_geometry")


@pytest.mark.parametrize("coords", [[2.35, 48.85], [25.0, 50.0], [31.0, 45.0], [25.0, 43.0]])
async def test_outside_coverage(
    client: AsyncClient, db: Database, login_as: LoginAs, coords: list[float]
) -> None:
    await as_editor(db, login_as)
    response = await client.post(
        ADMIN_URL, json=payload(geometry={"type": "Point", "coordinates": coords})
    )
    assert (response.status_code, await code(response)) == (422, "outside_coverage")


async def test_unknown_references(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    missing = "00000000-0000-4000-8000-000000000000"
    response = await client.post(ADMIN_URL, json=payload(trail_ids=[missing]))
    assert await code(response) == "unknown_trail"
    response = await client.post(ADMIN_URL, json=payload(area_ids=[missing]))
    assert await code(response) == "unknown_area"


async def test_create_links_trails_and_audits(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await user_factory(db)
    await login_as(user, roles=["admin"])
    trail = await trail_factory(db)
    area = await area_factory(db)
    created = await make_alert(client, trail_ids=[str(trail["_id"])], area_ids=[str(area["_id"])])
    assert created["trail_ids"] == [str(trail["_id"])]
    entries = [e async for e in db[m.AUDIT_LOG].find({"action": "alert.create"})]
    assert len(entries) == 1
    assert entries[0]["actor_id"] == user["_id"]
    assert entries[0]["target_id"] == created["id"]
    assert entries[0]["before"] is None
    assert entries[0]["after"]["title"]["ro"] == "Traseu închis"


async def test_patch_updates_and_audits_before_and_after(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    created = await make_alert(client)
    response = await client.patch(
        f"{ADMIN_URL}/{created['id']}", json={"severity": "critical", "valid_until": None}
    )
    assert response.status_code == 200
    assert response.json()["severity"] == "critical"
    assert response.json()["title"]["ro"] == "Traseu închis"  # untouched fields stay
    entry = await db[m.AUDIT_LOG].find_one({"action": "alert.update"})
    assert entry is not None
    assert (entry["before"]["severity"], entry["after"]["severity"]) == ("warning", "critical")


async def test_patch_is_validated_like_create(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    created = await make_alert(client)
    url = f"{ADMIN_URL}/{created['id']}"
    response = await client.patch(url, json={"source": {"name": "x", "url": "http://x.example"}})
    assert await code(response) == "source_required"
    response = await client.patch(url, json={"geometry": point(0, 50.0)})
    assert await code(response) == "outside_coverage"
    assert (
        await client.patch(f"{ADMIN_URL}/{'0' * 8}-0000-4000-8000-{'0' * 12}", json={})
    ).status_code == 404


async def test_expire_is_audited_once(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    created = await make_alert(client)
    for _ in range(2):
        assert (await client.post(f"{ADMIN_URL}/{created['id']}/expire")).status_code == 200
    assert await db[m.AUDIT_LOG].count_documents({"action": "alert.expire"}) == 1
    entry = await db[m.AUDIT_LOG].find_one({"action": "alert.expire"})
    assert entry is not None
    assert entry["before"]["expired_at"] is None
    assert entry["after"]["expired_at"] is not None
    assert (await client.get("/api/v1/alerts")).json() == {"items": []}


async def test_park_admin_only_inside_their_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db, geom=AREA_GEOM)
    await login_as(await user_factory(db), roles=[("park_admin", "area", area["_id"])])
    inside = await client.post(ADMIN_URL, json=payload(geometry=point()))
    assert inside.status_code == 201
    outside = await client.post(
        ADMIN_URL, json=payload(geometry={"type": "Point", "coordinates": [24.0, 46.5]})
    )
    assert (outside.status_code, await code(outside)) == (403, "forbidden")
    # Moving an existing alert out of the area is refused too.
    moved = await client.patch(
        f"{ADMIN_URL}/{inside.json()['id']}",
        json={"geometry": {"type": "Point", "coordinates": [24.0, 46.5]}},
    )
    assert moved.status_code == 403
    assert (await client.post(f"{ADMIN_URL}/{inside.json()['id']}/expire")).status_code == 200


async def test_park_admin_cannot_touch_alerts_outside_their_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    far = await make_alert(client, geometry={"type": "Point", "coordinates": [24.0, 46.5]})
    area = await area_factory(db, geom=AREA_GEOM)
    await login_as(await user_factory(db), roles=[("park_admin", "area", area["_id"])])
    assert (await client.post(f"{ADMIN_URL}/{far['id']}/expire")).status_code == 403
    assert (
        await client.patch(f"{ADMIN_URL}/{far['id']}", json={"severity": "info"})
    ).status_code == 403
