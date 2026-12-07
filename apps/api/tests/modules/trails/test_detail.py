"""GET /api/v1/trails/{slug}: the trail page payload, errors, ETag and 304."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import area_factory, poi_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.trails.service import etag_matches, trail_etag

from .conftest import make_trail

URL = "/api/v1/trails"

GEOMETRY = {"type": "MultiLineString", "coordinates": [[[25.45, 45.40], [25.46, 45.41]]]}
OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"

pytestmark = pytest.mark.usefixtures("db")


async def link(db: Database, trail: Document, poi: Document, along: int, away: int = 20) -> None:
    await db[m.TRAIL_POIS].insert_one(
        {
            "trail_id": trail["_id"],
            "poi_id": poi["_id"],
            "distance_along_m": along,
            "distance_from_trail_m": away,
        }
    )


async def detail(client: AsyncClient, slug: str, **headers: str) -> Any:
    response = await client.get(f"{URL}/{slug}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


async def test_toate_campurile_din_contract(client: AsyncClient, db: Database) -> None:
    area = await area_factory(db, name="Parcul Natural Bucegi")
    trail = await make_trail(
        db,
        slug="complet",
        name="Bușteni – Cabana Omu",
        geom=GEOMETRY,
        description="Un traseu clasic.",
        website="https://exemplu.ro/traseu",
        operator="Asociația Exemplu",
        network="rwn",
        length_m=21000,
        ascent_m=1100,
        min_ele_m=820,
        max_ele_m=1960,
        duration_s=18000,
        duration_reverse_s=13500,
        direction_confidence="low",
        osm_direction_reversed=True,
        gap_count=2,
        gap_length_m=340,
        osm_type="r",
        osm_id=123456,
        osm_timestamp=datetime(2026, 11, 30, 10, 0, tzinfo=UTC),
        imported_at=datetime(2026, 12, 7, 3, 10, tzinfo=UTC),
        tags={"dog": "leashed", "wheelchair": None, "internal": "secret", "operator": "x"},
    )
    await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": area["_id"]})

    body = await detail(client, "complet")

    assert body["id"] == str(trail["_id"])
    assert body["name"] == "Bușteni – Cabana Omu"
    assert body["areas"][0]["name"] == "Parcul Natural Bucegi"
    assert body["description"] == "Un traseu clasic."
    assert body["website"] == "https://exemplu.ro/traseu"
    assert body["operator"] == "Asociația Exemplu"
    assert body["network"] == "rwn"
    assert (body["min_ele_m"], body["max_ele_m"]) == (820, 1960)
    assert body["duration_reverse_s"] == 13500
    assert body["direction_confidence"] == "low"
    assert body["osm_direction_reversed"] is True
    assert body["gaps"] == {"count": 2, "length_m": 340}
    assert body["geometry"] == GEOMETRY
    assert body["pois"] == []
    assert body["stages"] == []
    assert body["parent"] is None
    assert body["source"] == {
        "type": "osm",
        "osm_type": "relation",
        "osm_id": 123456,
        "osm_url": "https://www.openstreetmap.org/relation/123456",
        "osm_timestamp": "2026-11-30T10:00:00Z",
        "imported_at": "2026-12-07T03:10:00Z",
    }
    assert body["attribution"][0] == OSM_ATTRIBUTION
    assert "Copernicus DEM GLO-30" in body["attribution"][1]
    # Only the public tag keys, with their value, even when it is null.
    assert body["tags"] == {"dog": "leashed", "wheelchair": None}


async def test_valori_necunoscute_sunt_null(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="gol")
    body = await detail(client, "gol")
    for key in (
        "description",
        "website",
        "operator",
        "network",
        "min_ele_m",
        "max_ele_m",
        "duration_reverse_s",
        "parent",
    ):
        assert body[key] is None, key
    assert body["direction_confidence"] == "unknown"
    assert body["osm_direction_reversed"] is False
    assert body["gaps"] == {"count": 0, "length_m": 0}
    assert body["source"]["osm_timestamp"] is None
    assert body["source"]["imported_at"] is None
    assert body["tags"] == {}
    # No elevation data: the DEM is not credited.
    assert body["attribution"] == [OSM_ATTRIBUTION]


async def test_retea_necunoscuta_devine_null(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="retea", network="xyz")
    assert (await detail(client, "retea"))["network"] is None


async def test_poi_sortate_dupa_distanta_pe_traseu(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-poi")
    far = await poi_factory(db, category="peak", name="Vârf", ele_m=2100.4)
    near = await poi_factory(
        db,
        category="alpine_hut",
        name="Cabana Exemplu",
        ele_m=1650,
        geom={"type": "Point", "coordinates": [25.47, 45.42]},
    )
    middle = await poi_factory(db, category="spring", name=None, ele_m=None)
    retired = await poi_factory(db, category="parking", status="retired")
    other = await make_trail(db, slug="alt-traseu")
    elsewhere = await poi_factory(db, category="shelter")
    await link(db, trail, far, 9000)
    await link(db, trail, near, 4200, away=35)
    await link(db, trail, middle, 6000)
    await link(db, trail, retired, 100)
    await link(db, other, elsewhere, 50)

    pois = (await detail(client, "cu-poi"))["pois"]

    assert [p["category"] for p in pois] == ["alpine_hut", "spring", "peak"]
    assert pois[0] == {
        "id": str(near["_id"]),
        "category": "alpine_hut",
        "name": "Cabana Exemplu",
        "ele_m": 1650,
        "distance_along_m": 4200,
        "distance_from_trail_m": 35,
        "geometry": {"type": "Point", "coordinates": [25.47, 45.42]},
    }
    assert pois[1]["name"] is None
    assert pois[1]["ele_m"] is None
    assert pois[2]["ele_m"] == 2100


async def test_etape_si_parinte(client: AsyncClient, db: Database) -> None:
    parent = await make_trail(db, slug="superruta", name="Drumul Mare")
    await make_trail(
        db, slug="etapa-2", name="Etapa 2", parent_id=parent["_id"], stage_number=2, length_m=15000
    )
    await make_trail(
        db,
        slug="etapa-1",
        name="Etapa 1",
        parent_id=parent["_id"],
        stage_number=1,
        length_m=21000,
        tags={"generated_stage": True},
    )
    await make_trail(db, slug="etapa-ascunsa", parent_id=parent["_id"], status="hidden")
    await make_trail(db, slug="etapa-retrasa", parent_id=parent["_id"], status="retired")

    body = await detail(client, "superruta")
    assert body["parent"] is None
    assert body["stages"] == [
        {"slug": "etapa-1", "name": "Etapa 1", "stage_number": 1, "length_m": 21000},
        {"slug": "etapa-2", "name": "Etapa 2", "stage_number": 2, "length_m": 15000},
    ]

    stage = await detail(client, "etapa-1")
    assert stage["parent"] == {"slug": "superruta", "name": "Drumul Mare"}
    assert stage["stages"] == []
    assert stage["tags"] == {"generated_stage": True}


async def test_trasee_retras_da_410(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(
        db,
        slug="retras",
        name="Traseu vechi",
        status="retired",
        retired_at=datetime(2026, 5, 1, 12, 0, tzinfo=UTC),
    )
    response = await client.get(f"{URL}/retras")
    assert response.status_code == 410
    error = response.json()["error"]
    assert error["code"] == "trail_retired"
    assert error["details"] == {
        "retired_at": "2026-05-01T12:00:00Z",
        "name": "Traseu vechi",
        "osm_url": f"https://www.openstreetmap.org/relation/{trail['osm_id']}",
    }


@pytest.mark.parametrize("slug", ["ascuns", "nu-exista"])
async def test_ascuns_sau_inexistent_da_404(client: AsyncClient, db: Database, slug: str) -> None:
    await make_trail(db, slug="ascuns", status="hidden")
    response = await client.get(f"{URL}/{slug}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


async def test_raspuns_identic_cu_sau_fara_sesiune(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await make_trail(db, slug="public")
    anonymous = await detail(client, "public")
    await login_as(await user_factory(db))
    assert await detail(client, "public") == anonymous


async def test_nume_in_engleza_pentru_traseu_fara_nume(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="fara-nume", name=None)
    assert (await detail(client, "fara-nume"))["name"] == "Traseu fără nume"
    en = await detail(client, "fara-nume", **{"Accept-Language": "en"})
    assert en["name"] == "Unnamed trail"


async def test_etag_si_304(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-etag")
    first = await client.get(f"{URL}/cu-etag")
    etag = first.headers["etag"]
    assert etag
    assert "Accept-Language" in first.headers["vary"]

    same = await client.get(f"{URL}/cu-etag", headers={"If-None-Match": etag})
    assert same.status_code == 304
    assert same.content == b""
    assert same.headers["etag"] == etag

    other = await client.get(f"{URL}/cu-etag", headers={"If-None-Match": '"altceva"'})
    assert other.status_code == 200

    await db[m.TRAILS].update_one(
        {"_id": trail["_id"]}, {"$set": {"updated_at": datetime(2030, 1, 1, tzinfo=UTC)}}
    )
    changed = await client.get(f"{URL}/cu-etag", headers={"If-None-Match": etag})
    assert changed.status_code == 200
    assert changed.headers["etag"] != etag


def test_etag_depinde_de_updated_at_si_limba() -> None:
    doc = {"_id": uuid.uuid4(), "updated_at": datetime(2026, 1, 1, tzinfo=UTC)}
    later = {**doc, "updated_at": datetime(2026, 1, 2, tzinfo=UTC)}
    assert trail_etag(doc, "ro") == trail_etag(dict(doc), "ro")
    assert trail_etag(doc, "ro") != trail_etag(later, "ro")
    assert trail_etag(doc, "ro") != trail_etag(doc, "en")


def test_if_none_match() -> None:
    etag = 'W/"abc"'
    assert etag_matches('W/"abc"', etag)
    assert etag_matches('"abc"', etag)
    assert etag_matches('"x", W/"abc"', etag)
    assert etag_matches("*", etag)
    assert not etag_matches('"x"', etag)
    assert not etag_matches(None, etag)
    assert not etag_matches("", etag)
