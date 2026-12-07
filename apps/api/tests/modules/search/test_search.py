"""GET /api/v1/search: diacritics, typos, aliases, filters, proximity and errors."""

from typing import Any

import pytest
from factories import area_factory, poi_factory, trail_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.search.service import search_refresh
from montaro_api.modules.search.text import search_normalize, trigrams, word_similarity

URL = "/api/v1/search"

pytestmark = pytest.mark.usefixtures("db")


async def names(client: AsyncClient, **params: Any) -> list[str]:
    response = await client.get(URL, params=params)
    assert response.status_code == 200, response.text
    return [item["name"] for item in response.json()["items"]]


def square(lon: float, lat: float, size: float = 0.2) -> dict[str, Any]:
    ring = [[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]
    return {"type": "MultiPolygon", "coordinates": [[ring]]}


# --- normalization ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Vârful Omu", "varful omu"),
        ("Munții Făgăraș", "muntii fagaras"),
        ("Ţarcu", "tarcu"),  # ţ cu sedilă
        ("Țarcu", "tarcu"),  # ț cu virgulă
        ("Şaua Strunga", "saua strunga"),
        ("Hargita-hegység", "hargita hegyseg"),
        ("Győr", "gyor"),
        ("Großer Schneeberg", "grosser schneeberg"),
        ("  Piatra   Craiului!  ", "piatra craiului"),
        ("", ""),
    ],
)
def test_normalizare(raw: str, expected: str) -> None:
    assert search_normalize(raw) == expected


def test_trigrame_ca_pg_trgm() -> None:
    assert trigrams("omu") == {"  o", " om", "omu", "mu "}
    assert word_similarity("omu", "varful omu") == 1.0


# --- endpoint --------------------------------------------------------------------------------


async def test_fara_diacritice_si_cu_sedila(client: AsyncClient, db: Database) -> None:
    await poi_factory(db, name="Vârful Omu", category="peak")
    await area_factory(db, name="Munții Făgăraș", kind="massif")
    await poi_factory(db, name="Vârful Țarcu", category="peak")
    await search_refresh(db)
    assert (await names(client, q="Varful Omu"))[0] == "Vârful Omu"
    assert (await names(client, q="fagaras"))[0] == "Munții Făgăraș"
    assert (await names(client, q="Ţarcu"))[0] == "Vârful Țarcu"


async def test_greseala_de_tipar(client: AsyncClient, db: Database) -> None:
    await area_factory(db, name="Bucegi", kind="massif")
    await poi_factory(db, name="Cabana Babele", category="alpine_hut")
    await poi_factory(db, name="Bucium", category="place")
    await trail_factory(db, name="Bușteni – Cabana Caraiman")
    await search_refresh(db)
    assert "Bucegi" in (await names(client, q="Bucgi"))[:3]


async def test_alias_maghiar(client: AsyncClient, db: Database) -> None:
    await poi_factory(db, name="Munții Harghita", category="place", tags={"name:hu": "Hargita"})
    await search_refresh(db)
    response = await client.get(URL, params={"q": "Hargita"})
    item = response.json()["items"][0]
    assert item["name"] == "Munții Harghita"  # numele principal, găsit după alias
    assert item["type"] == "poi"


async def test_un_rezultat_pe_entitate(client: AsyncClient, db: Database) -> None:
    await trail_factory(db, name="Omu", from_name="Omu", to_name="Omu Mic")
    await search_refresh(db)
    assert await names(client, q="omu") == ["Omu"]


async def test_formatul_rezultatelor(client: AsyncClient, db: Database) -> None:
    county = await area_factory(db, name="Prahova", kind="county", geom=square(25.3, 45.3))
    trail = await trail_factory(
        db,
        name="Bușteni – Vârful Omu",
        marking={"shape": "stripe", "color": "red", "raw": "red:white:red_bar"},
        length_m=9800,
        start_point={"type": "Point", "coordinates": [25.457, 45.404]},
    )
    poi = await poi_factory(db, name="Vârful Omu", category="peak")
    await search_refresh(db)
    items = {i["type"]: i for i in (await client.get(URL, params={"q": "omu"})).json()["items"]}
    assert items["trail"] == {
        "type": "trail",
        "id": str(trail["_id"]),
        "slug": trail["slug"],
        "name": "Bușteni – Vârful Omu",
        "subtitle": None,
        "category": None,
        "marking": {"shape": "stripe", "color": "red"},
        "length_m": 9800,
        "center": [25.457, 45.404],
        "score": items["trail"]["score"],
    }
    assert items["poi"]["id"] == str(poi["_id"])
    assert items["poi"]["slug"] is None
    assert items["poi"]["category"] == "peak"
    assert items["poi"]["subtitle"] == "Prahova"
    assert items["poi"]["marking"] is None
    assert items["poi"]["length_m"] is None
    assert 0 < items["poi"]["score"]
    county_item = (await client.get(URL, params={"q": "prahova"})).json()["items"][0]
    assert county_item["id"] == str(county["_id"])
    assert county_item["category"] == "county"
    assert county_item["subtitle"] is None


async def test_lungime_necunoscuta_e_null(client: AsyncClient, db: Database) -> None:
    await trail_factory(db, name="Traseu fără marcaj", length_m=0, marking=None)
    await search_refresh(db)
    item = (await client.get(URL, params={"q": "traseu"})).json()["items"][0]
    assert item["marking"] is None


async def test_types(client: AsyncClient, db: Database) -> None:
    await trail_factory(db, name="Cabana Omu")
    await poi_factory(db, name="Cabana Omu", category="alpine_hut")
    await area_factory(db, name="Omu", kind="massif")
    await search_refresh(db)
    response = await client.get(URL, params={"q": "omu", "types": "poi"})
    assert {i["type"] for i in response.json()["items"]} == {"poi"}
    response = await client.get(URL, params={"q": "omu", "types": "trail,area"})
    assert {i["type"] for i in response.json()["items"]} == {"trail", "area"}


async def test_near_favorizeaza_rezultatele_apropiate(client: AsyncClient, db: Database) -> None:
    await poi_factory(
        db,
        name="Izvorul Rece",
        category="spring",
        geom={"type": "Point", "coordinates": [22.5, 45.2]},
    )
    await poi_factory(
        db,
        name="Izvorul Rece",
        category="spring",
        geom={"type": "Point", "coordinates": [25.5, 45.4]},
    )
    await search_refresh(db)
    far_first = (await client.get(URL, params={"q": "izvorul rece", "near": "22.5,45.2"})).json()
    near_first = (await client.get(URL, params={"q": "izvorul rece", "near": "25.5,45.4"})).json()
    assert far_first["items"][0]["center"] == [22.5, 45.2]
    assert near_first["items"][0]["center"] == [25.5, 45.4]
    assert near_first["items"][0]["score"] > near_first["items"][1]["score"]


async def test_trasee_retrase_si_ascunse_lipsesc(client: AsyncClient, db: Database) -> None:
    await trail_factory(db, name="Traseu activ")
    await trail_factory(db, name="Traseu retras", status="retired")
    await trail_factory(db, name="Traseu ascuns", status="hidden")
    await search_refresh(db)
    assert await names(client, q="traseu") == ["Traseu activ"]


async def test_limit(client: AsyncClient, db: Database) -> None:
    for i in range(30):
        await poi_factory(db, name=f"Stâna {i}", category="place")
    await search_refresh(db)
    assert len(await names(client, q="stana")) == 10
    assert len(await names(client, q="stana", limit=25)) == 25
    response = await client.get(URL, params={"q": "stana", "limit": 26})
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("q", "code"),
    [("a", "query_too_short"), ("  a  ", "query_too_short"), ("x" * 101, "query_too_long")],
)
async def test_lungimea_interogarii(client: AsyncClient, q: str, code: str) -> None:
    response = await client.get(URL, params={"q": q})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == code


@pytest.mark.parametrize(
    ("params", "field"),
    [({"q": "omu", "types": "trail,lac"}, "types"), ({"q": "omu", "near": "x,y"}, "near")],
)
async def test_parametri_invalizi(client: AsyncClient, params: dict[str, str], field: str) -> None:
    response = await client.get(URL, params=params)
    assert response.status_code == 422
    assert response.json()["error"]["details"]["fields"][0]["field"] == field


async def test_fara_rezultate(client: AsyncClient, db: Database) -> None:
    await search_refresh(db)
    assert await names(client, q="nimic de gasit") == []
