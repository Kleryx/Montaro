"""Editorial massif outlines: roles, validation, trail links, search and audit."""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.search.schema import SEARCH_DOCUMENTS
from tests.factories import area_factory, trail_factory, user_factory

URL = "/api/v1/admin/areas"
LoginAs = Any


def square(west: float, south: float, size: float) -> dict[str, Any]:
    east, north = west + size, south + size
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {"type": "MultiPolygon", "coordinates": [[ring]]}


# Around Bucegi (lon, lat); 0.1 degrees is about 8 x 11 km.
INSIDE = {"type": "MultiLineString", "coordinates": [[[25.46, 45.40], [25.46, 45.42]]]}
OUTSIDE = {"type": "MultiLineString", "coordinates": [[[26.50, 45.40], [26.50, 45.42]]]}
MASSIF = square(25.40, 45.35, 0.15)


async def as_editor(db: Database, login_as: LoginAs, role: str = "editor") -> None:
    await login_as(await user_factory(db), roles=[role])


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def create(client: AsyncClient, name: str = "Bucegi", geometry: Any = MASSIF) -> Any:
    return await client.post(URL, json={"name": name, "geometry": geometry})


async def linked(db: Database, area_id: Any) -> set[Any]:
    return {d["trail_id"] async for d in db[m.TRAIL_AREAS].find({"area_id": area_id})}


async def test_roles(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    assert (await client.get(URL)).status_code == 401
    await login_as(await user_factory(db))
    for response in (await client.get(URL), await create(client)):
        assert (response.status_code, await code(response)) == (403, "forbidden")
    await login_as(
        await user_factory(db), roles=[("park_admin", "area", (await area_factory(db))["_id"])]
    )
    assert (await client.get(URL)).status_code == 403


@pytest.mark.parametrize("role", ["editor", "admin"])
async def test_editors_and_admins_may_create(
    client: AsyncClient, db: Database, login_as: LoginAs, role: str
) -> None:
    await as_editor(db, login_as, role)
    response = await create(client)
    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["name"], body["kind"], body["source"], body["editable"]) == (
        "Bucegi", "massif", "editor", True,
    )  # fmt: skip
    stored = await db[m.AREAS].find_one({"_id": uuid.UUID(body["id"])})
    assert stored is not None and stored["source"] == "editor" and stored["status"] == "active"
    assert stored["name_normalized"] == "bucegi"


@pytest.mark.parametrize("name", ["", " ", "A", "  B  ", "x" * 81])
async def test_name_length(client: AsyncClient, db: Database, login_as: LoginAs, name: str) -> None:
    await as_editor(db, login_as)
    response = await create(client, name)
    assert (response.status_code, await code(response)) == (422, "invalid_name")


async def test_name_length_limits_are_accepted(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    assert (await create(client, "Ar", square(25.0, 45.0, 0.1))).status_code == 201
    assert (await create(client, "x" * 80, square(26.0, 45.0, 0.1))).status_code == 201


async def test_name_must_be_unique_among_massifs(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    assert (await create(client, "Piatra Craiului")).status_code == 201
    for name in ("Piatra Craiului", "piatra  craiului", "PIATRA CRAIULUI"):
        response = await create(client, name)
        assert (response.status_code, await code(response)) == (422, "name_taken")
    # A county or a protected area with the same name does not clash.
    await area_factory(db, kind="county", name="Brașov")
    assert (await create(client, "Brașov")).status_code == 201


async def test_rename_keeps_own_name_and_rejects_taken(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    first = (await create(client, "Făgăraș")).json()
    await create(client, "Retezat", square(22.8, 45.3, 0.1))
    same = await client.patch(f"{URL}/{first['id']}", json={"name": "Făgăraș"})
    assert same.status_code == 200
    clash = await client.patch(f"{URL}/{first['id']}", json={"name": "retezat"})
    assert (clash.status_code, await code(clash)) == (422, "name_taken")


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "Polygon", "coordinates": MASSIF["coordinates"][0]},
        {"type": "MultiPolygon", "coordinates": []},
        # Bow-tie: a self-intersecting ring.
        {"type": "MultiPolygon", "coordinates": [[[[25.4, 45.3], [25.5, 45.4], [25.5, 45.3], [25.4, 45.4], [25.4, 45.3]]]]},  # noqa: E501
        {"type": "MultiPolygon", "coordinates": [[[[25.4, 45.3], [25.5, 45.3], [25.4, 45.3]]]]},
        {"type": "MultiPolygon", "coordinates": "x"},
        {"type": "Nope"},
        {},
    ],
)  # fmt: skip
async def test_invalid_geometry(
    client: AsyncClient, db: Database, login_as: LoginAs, geometry: Any
) -> None:
    await as_editor(db, login_as)
    response = await create(client, geometry=geometry)
    assert (response.status_code, await code(response)) == (422, "invalid_geometry")


async def test_geometry_outside_coverage(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    for geometry in (square(2.0, 48.0, 0.2), square(19.4, 45.0, 0.2), square(30.4, 45.0, 0.2)):
        response = await create(client, geometry=geometry)
        assert (response.status_code, await code(response)) == (422, "outside_coverage")


async def test_area_limit_of_5000_km2(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    # A 0.8 degree square is about 5 570 km2, a 0.35 degree square about 1 070 km2.
    big = await create(client, "Mare", square(24.0, 45.0, 0.8))
    assert (big.status_code, await code(big)) == (422, "area_too_large")
    ok = await create(client, "Mic", square(24.0, 45.0, 0.35))
    assert ok.status_code == 201
    assert 800 < ok.json()["area_km2"] < 1200


async def test_rejected_requests_change_nothing(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    await create(client, "Mare", square(24.0, 45.0, 0.8))
    await create(client, "A")
    assert await db[m.AREAS].count_documents({}) == 0
    assert await db[m.AUDIT_LOG].count_documents({}) == 0


async def test_trails_inside_are_linked_after_create(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    inside = await trail_factory(db, geom=INSIDE)
    outside = await trail_factory(db, geom=OUTSIDE)
    retired = await trail_factory(db, geom=INSIDE, status="retired")
    body = (await create(client)).json()
    area_id = uuid.UUID(body["id"])
    assert await linked(db, area_id) == {inside["_id"]}
    assert outside["_id"] not in await linked(db, area_id)
    assert retired["_id"] not in await linked(db, area_id)
    assert body["trail_count"] == 1


async def test_update_geometry_recomputes_links_and_leaves_others(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    inside = await trail_factory(db, geom=INSIDE)
    far = await trail_factory(db, geom=OUTSIDE)
    other = await area_factory(db, kind="massif", name="Alt masiv")
    await db[m.TRAIL_AREAS].insert_one({"trail_id": inside["_id"], "area_id": other["_id"]})
    body = (await create(client)).json()
    area_id = uuid.UUID(body["id"])
    response = await client.patch(
        f"{URL}/{body['id']}", json={"geometry": square(26.4, 45.35, 0.2)}
    )
    assert response.status_code == 200, response.text
    assert await linked(db, area_id) == {far["_id"]}
    assert await linked(db, other["_id"]) == {inside["_id"]}
    assert response.json()["trail_count"] == 1


async def test_rename_keeps_links(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    inside = await trail_factory(db, geom=INSIDE)
    body = (await create(client)).json()
    response = await client.patch(f"{URL}/{body['id']}", json={"name": "Bucegi (nou)"})
    assert response.status_code == 200
    assert await linked(db, uuid.UUID(body["id"])) == {inside["_id"]}


async def test_patch_validates_like_create(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    body = (await create(client)).json()
    for patch, expected in (
        ({"name": "A"}, "invalid_name"),
        ({"geometry": square(2.0, 48.0, 0.2)}, "outside_coverage"),
        ({"geometry": square(24.0, 45.0, 0.8)}, "area_too_large"),
        ({"geometry": {"type": "MultiPolygon", "coordinates": []}}, "invalid_geometry"),
    ):
        response = await client.patch(f"{URL}/{body['id']}", json=patch)
        assert (response.status_code, await code(response)) == (422, expected)


async def test_delete_removes_links_and_the_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    inside = await trail_factory(db, geom=INSIDE)
    other = await area_factory(db, kind="massif", name="Alt masiv")
    await db[m.TRAIL_AREAS].insert_one({"trail_id": inside["_id"], "area_id": other["_id"]})
    body = (await create(client)).json()
    area_id = uuid.UUID(body["id"])
    assert await linked(db, area_id) == {inside["_id"]}
    assert (await client.delete(f"{URL}/{body['id']}")).status_code == 204
    assert await linked(db, area_id) == set()
    assert await linked(db, other["_id"]) == {inside["_id"]}
    assert await db[m.AREAS].find_one({"_id": area_id}) is None
    assert (await client.delete(f"{URL}/{body['id']}")).status_code == 404


async def test_imported_zones_cannot_be_changed(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    osm = await area_factory(db, kind="massif", name="Masiv OSM")
    county = await area_factory(db, kind="county", name="Prahova")
    for area in (osm, county):
        patch = await client.patch(f"{URL}/{area['_id']}", json={"name": "Altceva"})
        assert (patch.status_code, await code(patch)) in {(403, "not_editable"), (404, "not_found")}
        assert (await client.delete(f"{URL}/{area['_id']}")).status_code in {403, 404}
    assert await db[m.AREAS].count_documents({}) == 2
    stored = await db[m.AREAS].find_one({"_id": osm["_id"]})
    assert stored is not None and stored["name"] == "Masiv OSM"


async def test_unknown_id_is_404(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    missing = "00000000-0000-4000-8000-000000000000"
    assert (await client.patch(f"{URL}/{missing}", json={"name": "Ab"})).status_code == 404
    assert (await client.delete(f"{URL}/{missing}")).status_code == 404


async def test_list_returns_only_massifs(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    await area_factory(db, kind="county", name="Prahova")
    await area_factory(db, kind="protected_area", name="Parcul Natural Bucegi")
    await area_factory(db, kind="massif", name="Masiv OSM")
    await create(client, "Zărnești")
    response = await client.get(f"{URL}?kind=massif")
    assert response.status_code == 200
    items = response.json()["items"]
    assert [(i["name"], i["source"], i["editable"]) for i in items] == [
        ("Masiv OSM", "osm", False),
        ("Zărnești", "editor", True),
    ]
    assert all(i["geometry"]["type"] == "MultiPolygon" for i in items)
    assert (await client.get(f"{URL}?kind=county")).status_code == 422


async def test_changes_refresh_search(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_editor(db, login_as)
    body = (await create(client, "Piatra Craiului")).json()
    rows = [r async for r in db[SEARCH_DOCUMENTS].find({"ref_id": uuid.UUID(body["id"])})]
    assert rows
    await client.patch(f"{URL}/{body['id']}", json={"name": "Craiului"})
    names = {r["name"] async for r in db[SEARCH_DOCUMENTS].find({"doc_type": "area"})}
    assert names == {"Craiului"}
    await client.delete(f"{URL}/{body['id']}")
    assert await db[SEARCH_DOCUMENTS].count_documents({"doc_type": "area"}) == 0


async def test_every_change_is_audited(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_editor(db, login_as)
    body = (await create(client, "Bucegi")).json()
    await client.patch(f"{URL}/{body['id']}", json={"name": "Bucegi 2"})
    await client.delete(f"{URL}/{body['id']}")
    by_action = {e["action"]: e async for e in db[m.AUDIT_LOG].find({})}
    assert set(by_action) == {"area.create", "area.update", "area.delete"}
    assert all(
        e["target_type"] == "area" and e["target_id"] == body["id"] for e in by_action.values()
    )
    created, updated, deleted = (
        by_action[a] for a in ("area.create", "area.update", "area.delete")
    )
    assert created["before"] is None and created["after"]["name"] == "Bucegi"
    assert updated["before"]["name"] == "Bucegi" and updated["after"]["name"] == "Bucegi 2"
    assert deleted["after"] is None and deleted["before"]["name"] == "Bucegi 2"
