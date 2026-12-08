"""GET /api/v1/pois/{id} and GET /api/v1/pois/nearby."""

import uuid
from typing import Any

import pytest
from factories import area_factory, poi_factory, trail_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.pois.service import bearing_deg, facts_from_tags

URL = "/api/v1/pois"
HUT = {"type": "Point", "coordinates": [25.47, 45.42]}

pytestmark = pytest.mark.usefixtures("db")


async def link(db: Database, trail: Document, poi: Document, away: int) -> None:
    await db[m.TRAIL_POIS].insert_one(
        {
            "trail_id": trail["_id"],
            "poi_id": poi["_id"],
            "distance_along_m": 500,
            "distance_from_trail_m": away,
        }
    )


async def get(client: AsyncClient, poi_id: Any, **headers: str) -> Any:
    response = await client.get(f"{URL}/{poi_id}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


# --- detail ----------------------------------------------------------------------------------


async def test_cabana_cu_toate_campurile(client: AsyncClient, db: Database) -> None:
    county = await area_factory(db, kind="county", name="Brașov")
    poi = await poi_factory(
        db,
        category="alpine_hut",
        name="Cabana Exemplu",
        ele_m=1650.4,
        geom=HUT,
        osm_id=1,
        tags={
            "opening_hours": "Mo-Su 08:00-20:00",
            "website": "https://exemplu.ro",
            "phone": "+40 700 000 000",
            "capacity": "40",
            "drinking_water": "yes",
        },
    )
    body = await get(client, poi["_id"])
    assert body["id"] == str(poi["_id"])
    assert body["category"] == "alpine_hut"
    assert body["name"] == "Cabana Exemplu"
    assert body["ele_m"] == 1650
    assert body["geometry"] == HUT
    assert body["facts"] == {
        "opening_hours": "Mo-Su 08:00-20:00",
        "website": "https://exemplu.ro",
        "phone": "+40 700 000 000",
        "capacity": 40,
        "drinking_water": True,
    }
    assert body["areas"] == [{"id": str(county["_id"]), "kind": "county", "name": "Brașov"}]
    assert body["source"] == {
        "osm_type": "node",
        "osm_id": 1,
        "osm_url": "https://www.openstreetmap.org/node/1",
    }
    assert "© OpenStreetMap contributors (ODbL)" in body["attribution"]


async def test_fapte_lipsa_sunt_null_nu_zero(client: AsyncClient, db: Database) -> None:
    poi = await poi_factory(db, category="alpine_hut", tags={})
    body = await get(client, poi["_id"])
    assert body["facts"] == {
        "opening_hours": None,
        "website": None,
        "phone": None,
        "capacity": None,
        "drinking_water": None,
    }


async def test_fara_altitudine_si_fara_nume(client: AsyncClient, db: Database) -> None:
    poi = await poi_factory(db, name=None, ele_m=None)
    body = await get(client, poi["_id"])
    assert body["name"] is None
    assert body["ele_m"] is None


async def test_zonele_sunt_cele_care_contin_punctul(client: AsyncClient, db: Database) -> None:
    inside = await area_factory(db, name="Bucegi")
    far = {
        "type": "MultiPolygon",
        "coordinates": [[[[26.0, 46.0], [26.1, 46.0], [26.1, 46.1], [26.0, 46.0]]]],
    }
    await area_factory(db, name="Departe", geom=far)
    await area_factory(db, name="Retrasă", status="retired")
    poi = await poi_factory(db)
    body = await get(client, poi["_id"])
    assert [a["id"] for a in body["areas"]] == [str(inside["_id"])]


async def test_traseele_la_cel_mult_100_m(client: AsyncClient, db: Database) -> None:
    poi = await poi_factory(db)
    near = await trail_factory(db, name="Traseu aproape", length_m=4000)
    nearest = await trail_factory(db, name="Traseu foarte aproape")
    edge = await trail_factory(db, name="Traseu la limită")
    too_far = await trail_factory(db, name="Traseu departe")
    retired = await trail_factory(db, name="Traseu retras", status="retired")
    for trail, away in ((near, 35), (nearest, 5), (edge, 100), (too_far, 101), (retired, 10)):
        await link(db, trail, poi, away)
    body = await get(client, poi["_id"])
    assert [(t["trail"]["slug"], t["distance_from_trail_m"]) for t in body["trails"]] == [
        (nearest["slug"], 5),
        (near["slug"], 35),
        (edge["slug"], 100),
    ]
    summary = body["trails"][1]["trail"]
    assert summary["id"] == str(near["_id"])
    assert summary["length_m"] == 4000
    assert {"name", "areas", "marking", "effort"} <= set(summary)


async def test_poi_retras_si_necunoscut_dau_404(client: AsyncClient, db: Database) -> None:
    retired = await poi_factory(db, status="retired")
    for value in (retired["_id"], uuid.uuid4(), "nu-e-uuid"):
        response = await client.get(f"{URL}/{value}")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    ("tags", "expected"),
    [
        ({"website": "javascript:alert(1)"}, {"website": None}),
        ({"contact:website": "http://exemplu.ro"}, {"website": "http://exemplu.ro"}),
        ({"contact:phone": "0700"}, {"phone": "0700"}),
        ({"capacity": "mulți"}, {"capacity": None}),
        ({"capacity": "0"}, {"capacity": 0}),
        ({"drinking_water": "no"}, {"drinking_water": False}),
        ({"drinking_water": "seasonal"}, {"drinking_water": None}),
        ({"opening_hours": "  "}, {"opening_hours": None}),
    ],
)
def test_faptele_din_etichete(tags: dict[str, str], expected: dict[str, Any]) -> None:
    facts = facts_from_tags(tags).model_dump()
    assert {key: facts[key] for key in expected} == expected


# --- nearby ----------------------------------------------------------------------------------


def at(lon: float, lat: float) -> dict[str, Any]:
    return {"geom": {"type": "Point", "coordinates": [lon, lat]}}


async def nearby(client: AsyncClient, **params: Any) -> list[dict[str, Any]]:
    response = await client.get(f"{URL}/nearby", params={"lon": 25.0, "lat": 45.0, **params})
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


async def test_nearby_sortate_dupa_distanta(client: AsyncClient, db: Database) -> None:
    far = await poi_factory(db, name="Departe", **at(25.0, 45.02))
    close = await poi_factory(db, name="Aproape", **at(25.0, 45.005))
    mid = await poi_factory(db, name="La mijloc", **at(25.01, 45.0))
    await poi_factory(db, name="În afara razei", **at(25.0, 45.5))
    items = await nearby(client, radius_m=3000)
    assert [i["id"] for i in items] == [str(close["_id"]), str(mid["_id"]), str(far["_id"])]
    assert [i["distance_m"] for i in items] == sorted(i["distance_m"] for i in items)
    assert 540 < items[0]["distance_m"] < 570
    assert set(items[0]) == {
        "id",
        "category",
        "name",
        "ele_m",
        "geometry",
        "distance_m",
        "bearing_deg",
    }


async def test_nearby_directia_in_grade_fata_de_nord(client: AsyncClient, db: Database) -> None:
    north = await poi_factory(db, **at(25.0, 45.005))
    east = await poi_factory(db, **at(25.007, 45.0))
    south = await poi_factory(db, **at(25.0, 44.995))
    west = await poi_factory(db, **at(24.993, 45.0))
    by_id = {i["id"]: i["bearing_deg"] for i in await nearby(client)}
    assert by_id[str(north["_id"])] == 0
    assert by_id[str(south["_id"])] == 180
    assert 89 <= by_id[str(east["_id"])] <= 90
    assert 270 <= by_id[str(west["_id"])] <= 271
    assert all(0 <= b < 360 for b in by_id.values())


def test_bearing_diagonala() -> None:
    assert bearing_deg(25.0, 45.0, 25.01, 45.01) in range(34, 37)
    assert bearing_deg(25.0, 45.0, 24.99, 45.01) in range(323, 326)


async def test_nearby_filtreaza_categorii_si_ignora_retrase(
    client: AsyncClient, db: Database
) -> None:
    hut = await poi_factory(db, category="alpine_hut", **at(25.0, 45.001))
    shelter = await poi_factory(db, category="shelter", **at(25.0, 45.002))
    await poi_factory(db, category="peak", **at(25.0, 45.003))
    await poi_factory(db, category="shelter", status="retired", **at(25.0, 45.0005))
    items = await nearby(client, categories="alpine_hut,shelter")
    assert [i["id"] for i in items] == [str(hut["_id"]), str(shelter["_id"])]
    assert len(await nearby(client)) == 3


async def test_nearby_limit(client: AsyncClient, db: Database) -> None:
    for i in range(1, 5):
        await poi_factory(db, **at(25.0, 45.0 + i * 0.001))
    assert len(await nearby(client, limit=2)) == 2


async def test_nearby_fara_rezultate(client: AsyncClient) -> None:
    assert await nearby(client) == []


@pytest.mark.parametrize(
    "params",
    [
        {"radius_m": 20001},
        {"radius_m": 0},
        {"categories": "alpine_hut,nu_exista"},
        {"limit": 0},
        {"limit": 101},
        {"lon": 181},
        {"lat": -91},
        {"lon": "abc"},
    ],
)
async def test_nearby_validare_422(client: AsyncClient, params: dict[str, Any]) -> None:
    response = await client.get(f"{URL}/nearby", params={"lon": 25.0, "lat": 45.0, **params})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


async def test_nearby_raza_maxima_acceptata(client: AsyncClient) -> None:
    assert await nearby(client, radius_m=20000) == []


async def test_nearby_cere_lon_si_lat(client: AsyncClient) -> None:
    response = await client.get(f"{URL}/nearby")
    assert response.status_code == 422
