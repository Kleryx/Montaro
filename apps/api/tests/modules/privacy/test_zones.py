"""Privacy zones: API, limit, ownership, point filtering, export and delete."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.privacy.delete import delete_user_data
from montaro_api.modules.privacy.export import export_user_data
from montaro_api.modules.privacy.schema import PRIVACY_ZONES
from montaro_api.modules.privacy.service import MAX_ZONES, apply_privacy_zones
from pymongo.errors import WriteError

URL = "/api/v1/me/privacy-zones"
LoginAs = Any
LON, LAT = 25.46, 45.40
M_PER_DEG_LAT = 111_195.0

pytestmark = pytest.mark.usefixtures("db")


def north(meters: float) -> list[float]:
    """A point `meters` north of the zone center."""
    return [LON, LAT + meters / M_PER_DEG_LAT]


def body(**extra: Any) -> dict[str, Any]:
    return {"label": "Acasă", "center": [LON, LAT], "radius_m": 200, **extra}


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


async def add(db: Database, user: Document, **fields: Any) -> Document:
    zone = {
        "_id": uuid.uuid4(),
        "user_id": user["_id"],
        "label": "Cabana",
        "center": {"type": "Point", "coordinates": [LON, LAT]},
        "radius_m": 200,
        "created_at": datetime.now(UTC),
        **fields,
    }
    await db[PRIVACY_ZONES].insert_one(zone)
    return zone


async def test_requires_login(client: AsyncClient) -> None:
    assert (await client.get(URL)).status_code == 401
    assert (await client.post(URL, json=body())).status_code == 401
    assert (await client.delete(f"{URL}/{uuid.uuid4()}")).status_code == 401


async def test_create_list_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    assert (await client.get(URL)).json() == {"items": []}
    created = await client.post(URL, json=body(label="  Acasă  ", radius_m=500))
    assert created.status_code == 201
    zone = created.json()
    assert set(zone) == {"id", "label", "center", "radius_m"}
    assert (zone["label"], zone["center"], zone["radius_m"]) == ("Acasă", [LON, LAT], 500)
    assert (await client.get(URL)).json() == {"items": [zone]}
    assert (await client.delete(f"{URL}/{zone['id']}")).status_code == 204
    assert (await client.get(URL)).json() == {"items": []}


@pytest.mark.parametrize(
    "bad",
    [
        {"radius_m": 300},
        {"radius_m": 0},
        {"label": ""},
        {"label": "   "},
        {"label": "x" * 41},
        {"center": [LON]},
        {"center": [181, LAT]},
        {"center": [LON, 91]},
    ],
)
async def test_invalid_input(
    client: AsyncClient, db: Database, login_as: LoginAs, bad: dict[str, Any]
) -> None:
    await logged_in(db, login_as)
    response = await client.post(URL, json=body(**bad))
    assert response.status_code == 422
    assert await db[PRIVACY_ZONES].count_documents({}) == 0


@pytest.mark.parametrize("radius", [200, 500, 1000])
async def test_allowed_radii(
    client: AsyncClient, db: Database, login_as: LoginAs, radius: int
) -> None:
    await logged_in(db, login_as)
    assert (await client.post(URL, json=body(radius_m=radius))).status_code == 201


async def test_label_of_40_characters_is_accepted(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    assert (await client.post(URL, json=body(label="x" * 40))).status_code == 201


async def test_limit_of_five_zones(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    for _ in range(MAX_ZONES):
        assert (await client.post(URL, json=body())).status_code == 201
    response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "privacy_zone_limit"
    assert await db[PRIVACY_ZONES].count_documents({}) == MAX_ZONES


async def test_limit_is_per_user(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    other = await user_factory(db)
    for _ in range(MAX_ZONES):
        await add(db, other)
    await logged_in(db, login_as)
    assert (await client.post(URL, json=body())).status_code == 201


async def test_deleting_frees_a_slot(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    ids = [(await client.post(URL, json=body())).json()["id"] for _ in range(MAX_ZONES)]
    assert (await client.delete(f"{URL}/{ids[0]}")).status_code == 204
    assert (await client.post(URL, json=body())).status_code == 201


async def test_other_users_zones_are_invisible_and_not_deletable(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    other = await user_factory(db)
    theirs = await add(db, other)
    await logged_in(db, login_as)
    assert (await client.get(URL)).json() == {"items": []}
    response = await client.delete(f"{URL}/{theirs['_id']}")
    assert response.status_code == 404
    assert await db[PRIVACY_ZONES].count_documents({"_id": theirs["_id"]}) == 1


async def test_delete_unknown_zone_is_404(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    assert (await client.delete(f"{URL}/{uuid.uuid4()}")).status_code == 404


async def test_list_is_in_creation_order(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    for label in ("A", "B", "C"):
        await client.post(URL, json=body(label=label))
    assert [z["label"] for z in (await client.get(URL)).json()["items"]] == ["A", "B", "C"]


async def test_validator_rejects_bad_documents(db: Database) -> None:
    user = await user_factory(db)
    with pytest.raises(WriteError):
        await add(db, user, radius_m=300)
    with pytest.raises(WriteError):
        await add(db, user, label="")


# apply_privacy_zones


async def test_points_at_199_and_201_m(db: Database) -> None:
    user = await user_factory(db)
    await add(db, user, radius_m=200)
    inside, outside = north(199), north(201)
    assert await apply_privacy_zones(db, user["_id"], [inside, outside]) == [outside]


@pytest.mark.parametrize(("radius", "inside", "outside"), [(500, 499, 501), (1000, 999, 1001)])
async def test_other_radii(db: Database, radius: int, inside: float, outside: float) -> None:
    user = await user_factory(db)
    await add(db, user, radius_m=radius)
    kept = await apply_privacy_zones(db, user["_id"], [north(inside), north(outside)])
    assert kept == [north(outside)]


async def test_a_point_in_any_zone_is_removed_and_order_is_kept(db: Database) -> None:
    user = await user_factory(db)
    await add(db, user, radius_m=200)
    await add(
        db,
        user,
        radius_m=200,
        center={"type": "Point", "coordinates": [LON + 0.1, LAT]},
    )
    far = [LON + 0.05, LAT]
    second_zone = [LON + 0.1, LAT + 0.0005]
    points = [far, [LON, LAT], second_zone, [LON - 0.05, LAT]]
    assert await apply_privacy_zones(db, user["_id"], points) == [far, [LON - 0.05, LAT]]


async def test_extra_values_are_kept_and_input_is_not_mutated(db: Database) -> None:
    user = await user_factory(db)
    await add(db, user)
    points = [[LON, LAT, 1500.0], [LON + 1, LAT, 1600.0]]
    assert await apply_privacy_zones(db, user["_id"], points) == [[LON + 1, LAT, 1600.0]]
    assert len(points) == 2


async def test_without_zones_nothing_is_removed(db: Database) -> None:
    user = await user_factory(db)
    points = [[LON, LAT], [LON + 1, LAT]]
    assert await apply_privacy_zones(db, user["_id"], points) == points
    assert await apply_privacy_zones(db, user["_id"], []) == []


async def test_only_the_owners_zones_apply(db: Database) -> None:
    owner = await user_factory(db)
    other = await user_factory(db)
    await add(db, owner)
    points = [[LON, LAT]]
    assert await apply_privacy_zones(db, other["_id"], points) == points
    assert await apply_privacy_zones(db, owner["_id"], points) == []


# export and delete


async def test_export_and_delete(db: Database) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    zone = await add(db, user, label="Casa")
    await add(db, other)
    exported = await export_user_data(db, user["_id"])
    assert [z["id"] for z in exported["privacy_zones"]] == [str(zone["_id"])]
    assert exported["privacy_zones"][0]["center"] == [LON, LAT]
    assert exported["privacy_zones"][0]["created_at"].endswith("Z")
    await delete_user_data(db, user["_id"])
    assert await db[PRIVACY_ZONES].count_documents({"user_id": user["_id"]}) == 0
    assert await db[PRIVACY_ZONES].count_documents({"user_id": other["_id"]}) == 1
