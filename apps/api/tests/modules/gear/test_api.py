"""/api/v1/gear: recommendations, packing lists, inventory, limits, export and delete.

These tests need MongoDB, so they run in CI only.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.gear import router as gear_router
from montaro_api.modules.gear.delete import delete_user_data
from montaro_api.modules.gear.export import export_user_data
from montaro_api.modules.gear.schema import GEAR_INVENTORY, GEAR_LISTS
from montaro_api.modules.gear.service import MAX_INVENTORY, MAX_LIST_ITEMS, MAX_LISTS
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.weather import router as weather_router
from montaro_api.modules.weather.models import Daily, Forecast, Hourly, ProviderInfo
from montaro_api.modules.weather.providers import ProviderError

BASE = "/api/v1/gear"
LoginAs = Any

pytestmark = pytest.mark.usefixtures("db")

DAY = date(2026, 12, 8)
NOW = datetime(2026, 12, 8, 10, 0, tzinfo=UTC)  # 12:00 in Romania
LINE = [[25.45, 45.40], [25.47, 45.40]]
INFO = ProviderInfo(id="fake", name="Fake", attribution="Fake data", url="https://fake.example")


class Anonymous:
    async def get_user(self, request: Any) -> None:
        return None


class FakeProvider:
    info = INFO

    def __init__(self, answer: Forecast | Exception) -> None:
        self.answer = answer
        self.calls = 0

    async def forecast(self, *args: Any, **kwargs: Any) -> Forecast:
        self.calls += 1
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def forecast(
    temp: float = 2.0, probability: float = 10.0, rain_mm: float = 0.0, **daily: Any
) -> Forecast:
    return Forecast(
        provider=INFO,
        hourly=[
            Hourly(
                time=datetime(2026, 12, 8, hour, tzinfo=UTC),
                temperature_c=temp,
                apparent_temperature_c=temp - 3,
                precipitation_probability_pct=probability,
                precipitation_mm=rain_mm,
            )
            for hour in (6, 9, 12, 15)
        ],
        daily=[Daily(date=DAY, temperature_min_c=temp - 4, temperature_max_c=temp + 2, **daily)],
    )


@pytest.fixture
def provider(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> FakeProvider:
    fake = FakeProvider(forecast())
    monkeypatch.setattr(weather_router, "weather_provider", lambda: fake)
    app.dependency_overrides[gear_router.current_time] = lambda: NOW
    return fake


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


async def make_trail(db: Database, **fields: Any) -> Document:
    values: dict[str, Any] = {
        "geom": {"type": "MultiLineString", "coordinates": [LINE]},
        "activity": "hiking",
        "duration_s": 6 * 3600,
        "max_ele_m": 2100,
        "descent_m": 900,
    }
    return await trail_factory(db, **{**values, **fields})


async def make_plan(db: Database, user: Document, visibility: str = "private") -> uuid.UUID:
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
            "geometry": {
                "type": "LineString",
                "coordinates": [[25.45, 45.4, 1200.0], [25.46, 45.42, 1500.0]],
            },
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


async def ask(client: AsyncClient, **params: Any) -> Any:
    return await client.get(f"{BASE}/recommendations", params={"date": DAY.isoformat(), **params})


def by_key(body: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {item["item_key"]: item for item in body["items"]}


# --- recommendations ---


async def test_trail_recommendations_are_public_and_explained(
    client: AsyncClient, db: Database, provider: FakeProvider, app: FastAPI
) -> None:
    trail = await make_trail(db, slug="omu")
    response = await ask(client, trail_slug="omu")
    assert response.status_code == 200
    body = response.json()
    assert body["rules_version"] == "2026-12"
    assert body["inputs"] == {
        "duration_s": 21600,
        "max_ele_m": 2100,
        "descent_m": 900,
        "activity": "hiking",
        "season": "winter",
        "forecast_available": True,
    }
    items = by_key(body)
    assert items["water"]["category"] == "essential"
    assert items["headlamp"]["category"] == "essential"  # six hours or more
    assert items["warm_layer"]["category"] == "essential"
    assert items["hat_gloves"]["category"] == "essential"
    assert items["microspikes"]["category"] == "recommended"
    assert items["trekking_poles"]["category"] == "recommended"
    assert {r["code"] for r in items["rain_jacket"]["reasons"]} >= {"high_altitude"}
    assert "helmet" not in items
    assert trail["slug"] == "omu"
    # One forecast, at the highest point or the start: not one per key point.
    assert provider.calls == 1


async def test_same_inputs_give_the_same_answer(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="omu")
    first = await ask(client, trail_slug="omu", with_dog="true")
    second = await ask(client, trail_slug="omu", with_dog="true")
    assert first.json() == second.json()
    assert "leash" in by_key(first.json())


async def test_options_with_kids_and_dog(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="omu")
    plain = by_key((await ask(client, trail_slug="omu")).json())
    assert not {"snacks", "dog_water"} & plain.keys()
    both = by_key((await ask(client, trail_slug="omu", with_kids="true", with_dog="true")).json())
    assert {"kids_spare_clothes", "snacks", "dog_water", "leash"} <= both.keys()


async def test_via_ferrata_gives_the_set_and_helmet(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="ferrata", activity="via_ferrata")
    items = by_key((await ask(client, trail_slug="ferrata")).json())
    assert items["via_ferrata_set"]["category"] == "essential"
    assert items["helmet"]["category"] == "essential"


async def test_without_a_forecast_the_answer_says_so(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="omu")
    provider.answer = ProviderError("down")
    body = (await ask(client, trail_slug="omu")).json()
    assert body["inputs"]["forecast_available"] is False
    items = by_key(body)
    for key in ("rain_jacket", "warm_layer", "hat_gloves"):
        assert "forecast_unavailable" in [r["code"] for r in items[key]["reasons"]]


async def test_date_beyond_the_forecast_is_not_an_error(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="omu")
    far = DAY + timedelta(days=40)
    response = await ask(client, trail_slug="omu", date=far.isoformat())
    assert response.status_code == 200
    assert response.json()["inputs"]["forecast_available"] is False
    assert provider.calls == 0


async def test_provider_not_configured_is_not_an_error(
    client: AsyncClient, db: Database, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    def missing() -> Any:
        raise AppError("provider_not_configured", 503, "No weather provider is configured.")

    monkeypatch.setattr(weather_router, "weather_provider", missing)
    app.dependency_overrides[gear_router.current_time] = lambda: NOW
    await make_trail(db, slug="omu")
    response = await ask(client, trail_slug="omu")
    assert response.status_code == 200
    assert response.json()["inputs"]["forecast_available"] is False


async def test_unknown_values_stay_null(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    await make_trail(db, slug="fara-date", duration_s=None, max_ele_m=None, descent_m=None)
    body = (await ask(client, trail_slug="fara-date")).json()
    assert body["inputs"]["duration_s"] is None
    assert body["inputs"]["max_ele_m"] is None
    assert "trekking_poles" not in by_key(body)


async def test_unknown_or_hidden_trail_is_404(
    client: AsyncClient, db: Database, provider: FakeProvider
) -> None:
    assert (await ask(client, trail_slug="nu-exista")).status_code == 404
    await make_trail(db, slug="ascuns", status="hidden")
    assert (await ask(client, trail_slug="ascuns")).status_code == 404


async def test_exactly_one_of_trail_and_plan(
    client: AsyncClient, db: Database, login_as: LoginAs, provider: FakeProvider
) -> None:
    await logged_in(db, login_as)
    assert (await ask(client)).status_code == 422
    both = await ask(client, trail_slug="x", plan_id=str(uuid.uuid4()))
    assert both.status_code == 422


async def test_plan_recommendations_for_the_owner_only(
    client: AsyncClient, db: Database, login_as: LoginAs, provider: FakeProvider
) -> None:
    owner = await user_factory(db)
    plan_id = await make_plan(db, owner)
    other = await user_factory(db)
    await login_as(other)
    assert (await ask(client, plan_id=str(plan_id))).status_code == 404
    shared = await make_plan(db, owner, visibility="link")
    assert (await ask(client, plan_id=str(shared))).status_code == 404

    await login_as(owner)
    response = await ask(client, plan_id=str(plan_id))
    assert response.status_code == 200
    body = response.json()
    assert body["inputs"]["max_ele_m"] == 1500
    assert body["inputs"]["duration_s"] == 3600
    assert body["inputs"]["activity"] == "hiking"
    assert by_key(body)["rain_jacket"]["category"] == "essential"


async def test_plan_without_a_session_is_401(
    client: AsyncClient, db: Database, provider: FakeProvider, app: FastAPI
) -> None:
    app.state.session_backend = Anonymous()
    owner = await user_factory(db)
    plan_id = await make_plan(db, owner)
    assert (await ask(client, plan_id=str(plan_id))).status_code == 401


# --- inventory ---


async def new_item(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await client.post(f"{BASE}/inventory", json={"name": "Rucsac", **overrides})
    assert response.status_code == 201
    body: dict[str, Any] = response.json()
    return body


async def test_inventory_crud(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    created = await new_item(
        client, category="other", weight_g=900, notes="35 l", expires_on="2027-03-01"
    )
    assert created["weight_g"] == 900
    assert created["expires_on"] == "2027-03-01"
    assert (await client.get(f"{BASE}/inventory")).json()["items"] == [created]

    patched = await client.patch(
        f"{BASE}/inventory/{created['id']}",
        json={"name": "Rucsac mare", "category": "clothing", "expires_on": None},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Rucsac mare"
    assert patched.json()["category"] == "clothing"
    assert patched.json()["expires_on"] is None
    assert patched.json()["weight_g"] == 900
    cleared = await client.patch(f"{BASE}/inventory/{created['id']}", json={"weight_g": None})
    assert cleared.json()["weight_g"] is None

    assert (await client.delete(f"{BASE}/inventory/{created['id']}")).status_code == 204
    assert (await client.delete(f"{BASE}/inventory/{created['id']}")).status_code == 404
    assert (await client.get(f"{BASE}/inventory")).json()["items"] == []


async def test_inventory_validation(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    url = f"{BASE}/inventory"
    assert (await client.post(url, json={"name": ""})).status_code == 422
    assert (await client.post(url, json={"name": "x" * 81})).status_code == 422
    assert (await client.post(url, json={"name": "A", "weight_g": -1})).status_code == 422
    assert (await client.post(url, json={"name": "A", "weight_g": 50001})).status_code == 422
    assert (await client.post(url, json={"name": "A", "notes": "n" * 501})).status_code == 422
    assert (await client.post(url, json={"name": "A", "category": "armă"})).status_code == 422
    assert (await client.post(url, json={"name": "A", "weight_g": 0})).status_code == 201
    created = await new_item(client)
    assert (await client.patch(f"{url}/{created['id']}", json={"name": None})).status_code == 422


async def test_inventory_limit(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    await db[GEAR_INVENTORY].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_id": user["_id"],
                "name": f"Obiect {i}",
                "category": "other",
                "weight_g": None,
                "notes": "",
                "expires_on": None,
                "created_at": stamp,
                "updated_at": stamp,
            }
            for i in range(MAX_INVENTORY)
        ]
    )
    response = await client.post(f"{BASE}/inventory", json={"name": "Unul în plus"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "limit_reached"


async def test_inventory_belongs_to_its_owner(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = await new_item(client)
    await logged_in(db, login_as)
    assert (await client.get(f"{BASE}/inventory")).json()["items"] == []
    assert (
        await client.patch(f"{BASE}/inventory/{created['id']}", json={"name": "X"})
    ).status_code == 404
    assert (await client.delete(f"{BASE}/inventory/{created['id']}")).status_code == 404


# --- lists ---


async def new_list(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await client.post(f"{BASE}/lists", json={"name": "Weekend", **overrides})
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_list_crud_and_weight(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    created = await new_list(
        client,
        items=[
            {"name": "Cort", "weight_g": 1500},
            {"name": "Apă", "weight_g": 1000, "checked": True},
            {"name": "Hartă"},
        ],
    )
    assert created["total_weight_g"] == 2500
    assert created["unknown_weight_count"] == 1
    assert created["trail_id"] is None
    assert [i["checked"] for i in created["items"]] == [False, True, False]
    assert (await client.get(f"{BASE}/lists")).json()["items"][0]["id"] == created["id"]
    assert (await client.get(f"{BASE}/lists/{created['id']}")).json() == created

    items = created["items"]
    items[0]["checked"] = True
    patched = await client.patch(
        f"{BASE}/lists/{created['id']}", json={"name": "Vineri", "items": items[:2]}
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Vineri"
    assert patched.json()["items"][0]["id"] == items[0]["id"]
    assert patched.json()["items"][0]["checked"] is True
    assert len(patched.json()["items"]) == 2

    assert (await client.delete(f"{BASE}/lists/{created['id']}")).status_code == 204
    assert (await client.get(f"{BASE}/lists/{created['id']}")).status_code == 404


async def test_weight_is_null_when_no_item_has_one(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = await new_list(client, items=[{"name": "Hartă"}])
    assert created["total_weight_g"] is None
    empty = await new_list(client)
    assert empty["total_weight_g"] is None
    assert empty["items"] == []


async def test_list_items_come_from_the_inventory(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    item = await new_item(client, name="Frontală", weight_g=90)
    created = await new_list(client, items=[{"inventory_item_id": item["id"]}])
    assert created["items"][0]["name"] == "Frontală"
    assert created["items"][0]["weight_g"] == 90
    assert created["total_weight_g"] == 90

    # Deleting the inventory item keeps the list item, without the link.
    assert (await client.delete(f"{BASE}/inventory/{item['id']}")).status_code == 204
    read = (await client.get(f"{BASE}/lists/{created['id']}")).json()
    assert read["items"][0]["name"] == "Frontală"
    assert read["items"][0]["inventory_item_id"] is None


async def test_list_cannot_use_someone_elses_inventory(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    item = await new_item(client)
    await logged_in(db, login_as)
    response = await client.post(
        f"{BASE}/lists", json={"name": "A", "items": [{"inventory_item_id": item["id"]}]}
    )
    assert response.status_code == 422


async def test_list_validation(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await logged_in(db, login_as)
    url = f"{BASE}/lists"
    assert (await client.post(url, json={"name": ""})).status_code == 422
    assert (
        await client.post(url, json={"name": "A", "items": [{"checked": True}]})
    ).status_code == 422
    duplicate = {"id": str(uuid.uuid4()), "name": "X"}
    assert (
        await client.post(url, json={"name": "A", "items": [duplicate, duplicate]})
    ).status_code == 422
    both = {"name": "A", "trail_id": str(uuid.uuid4()), "plan_id": str(uuid.uuid4())}
    assert (await client.post(url, json=both)).status_code == 422
    assert (
        await client.post(url, json={"name": "A", "trail_id": str(uuid.uuid4())})
    ).status_code == 404
    created = await new_list(client)
    assert (await client.patch(f"{url}/{created['id']}", json={"items": None})).status_code == 422


async def test_list_limits(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    too_many = [{"name": f"Obiect {i}"} for i in range(MAX_LIST_ITEMS + 1)]
    response = await client.post(f"{BASE}/lists", json={"name": "Mare", "items": too_many})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "limit_reached"
    ok = await new_list(client, items=too_many[:MAX_LIST_ITEMS])
    assert len(ok["items"]) == MAX_LIST_ITEMS
    await db[GEAR_LISTS].delete_many({})

    stamp = datetime(2026, 5, 1, tzinfo=UTC)
    await db[GEAR_LISTS].insert_many(
        [
            {
                "_id": uuid.uuid4(),
                "user_id": user["_id"],
                "name": f"Lista {i}",
                "trail_id": None,
                "plan_id": None,
                "items": [],
                "created_at": stamp,
                "updated_at": stamp,
            }
            for i in range(MAX_LISTS)
        ]
    )
    full = await client.post(f"{BASE}/lists", json={"name": "Una în plus"})
    assert full.status_code == 422
    assert full.json()["error"]["code"] == "limit_reached"


async def test_lists_belong_to_their_owner(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await logged_in(db, login_as)
    created = await new_list(client)
    await logged_in(db, login_as)
    assert (await client.get(f"{BASE}/lists")).json()["items"] == []
    assert (await client.get(f"{BASE}/lists/{created['id']}")).status_code == 404
    assert (
        await client.patch(f"{BASE}/lists/{created['id']}", json={"name": "X"})
    ).status_code == 404
    assert (await client.delete(f"{BASE}/lists/{created['id']}")).status_code == 404


async def test_list_from_recommendations(
    client: AsyncClient, db: Database, login_as: LoginAs, provider: FakeProvider
) -> None:
    await logged_in(db, login_as)
    trail = await make_trail(db, slug="omu")
    response = await client.post(
        f"{BASE}/lists/from-recommendations",
        json={"trail_slug": "omu", "date": DAY.isoformat(), "name": "Omu iarna"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["trail_id"] == str(trail["_id"])
    assert body["plan_id"] is None
    names = [i["name"] for i in body["items"]]
    assert "Apă" in names
    assert "Lanternă frontală" in names
    assert all(i["checked"] is False and i["weight_g"] is None for i in body["items"])
    assert body["total_weight_g"] is None

    english = await client.post(
        f"{BASE}/lists/from-recommendations",
        json={"trail_slug": "omu", "date": DAY.isoformat(), "name": "Omu"},
        headers={"Accept-Language": "en"},
    )
    assert "Water" in [i["name"] for i in english.json()["items"]]


async def test_list_from_recommendations_for_a_plan(
    client: AsyncClient, db: Database, login_as: LoginAs, provider: FakeProvider
) -> None:
    owner = await user_factory(db)
    plan_id = await make_plan(db, owner)
    await login_as(await user_factory(db))
    body = {"plan_id": str(plan_id), "date": DAY.isoformat(), "name": "Plan"}
    assert (await client.post(f"{BASE}/lists/from-recommendations", json=body)).status_code == 404
    await login_as(owner)
    response = await client.post(f"{BASE}/lists/from-recommendations", json=body)
    assert response.status_code == 201
    assert response.json()["plan_id"] == str(plan_id)
    assert (
        await client.post(f"{BASE}/lists/from-recommendations", json={**body, "trail_slug": "x"})
    ).status_code == 422


async def test_requires_login(client: AsyncClient, db: Database, app: FastAPI) -> None:
    app.state.session_backend = Anonymous()
    for path in ("lists", "inventory"):
        assert (await client.get(f"{BASE}/{path}")).status_code == 401
        assert (await client.post(f"{BASE}/{path}", json={"name": "A"})).status_code == 401


# --- export and delete ---


async def test_export_and_delete(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    user = await logged_in(db, login_as)
    item = await new_item(client, name="Frontală", weight_g=90, expires_on="2027-01-01")
    await new_list(client, items=[{"inventory_item_id": item["id"]}])
    other = await user_factory(db)
    await db[GEAR_INVENTORY].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": other["_id"],
            "name": "Al altuia",
            "category": "other",
            "weight_g": None,
            "notes": "",
            "expires_on": None,
            "created_at": datetime(2026, 5, 1, tzinfo=UTC),
            "updated_at": datetime(2026, 5, 1, tzinfo=UTC),
        }
    )

    exported = await export_user_data(db, user["_id"])
    assert [i["name"] for i in exported["gear_inventory"]] == ["Frontală"]
    assert exported["gear_inventory"][0]["expires_on"] == "2027-01-01"
    assert exported["gear_lists"][0]["items"][0]["inventory_item_id"] == item["id"]

    await delete_user_data(db, user["_id"])
    assert await db[GEAR_LISTS].count_documents({"user_id": user["_id"]}) == 0
    assert await db[GEAR_INVENTORY].count_documents({"user_id": user["_id"]}) == 0
    assert await db[GEAR_INVENTORY].count_documents({"user_id": other["_id"]}) == 1
