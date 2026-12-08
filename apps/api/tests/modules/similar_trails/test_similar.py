"""GET /api/v1/trails/{slug}/similar: filters, ranking, stage exclusion, empty list, cache.

The pure tests run anywhere; the endpoint tests need MongoDB and run only where it is available
(CI).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import trail_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.similar_trails.service import (
    CACHE_TTL_S,
    MAX_ITEMS,
    haversine_m,
    score,
)

URL = "/api/v1/trails"
LON, LAT = 25.46, 45.40
# One degree of latitude is about 111.2 km.
KM = 1 / 111.2


def place(north_km: float = 0.0) -> dict[str, Any]:
    lat = LAT + north_km * KM
    return {
        "geom": {
            "type": "MultiLineString",
            "coordinates": [[[LON, lat], [LON + 0.01, lat + 0.01]]],
        },
        "start_point": {"type": "Point", "coordinates": [LON, lat]},
    }


async def make(
    db: Database,
    slug: str,
    north_km: float = 0.0,
    length_m: int = 10_000,
    ascent_m: int | None = 500,
    **fields: Any,
) -> Document:
    values: dict[str, Any] = {
        "slug": slug,
        "name": slug,
        "activity": "hiking",
        "length_m": length_m,
        "ascent_m": ascent_m,
        **place(north_km),
    }
    return await trail_factory(db, **{**values, **fields})


async def slugs(client: AsyncClient, slug: str) -> list[str]:
    response = await client.get(f"{URL}/{slug}/similar")
    assert response.status_code == 200, response.text
    return [item["slug"] for item in response.json()["items"]]


def test_scorul_urmeaza_formula() -> None:
    assert score(0, 0, 10_000) == pytest.approx(1.0)
    assert score(25_000, 3_000, 10_000) == pytest.approx(0.4 * 0.7)
    assert score(5_000, -1_000, 10_000) == pytest.approx(0.6 * 0.8 + 0.4 * 0.9)


def test_distanta_haversine() -> None:
    assert haversine_m((LON, LAT), (LON, LAT)) == 0
    assert haversine_m((LON, LAT), (LON, LAT + 5 * KM)) == pytest.approx(5_000, rel=0.01)


@pytest.mark.usefixtures("db")
async def test_fixture_cu_10_trasee_respecta_conditiile_si_ordinea(
    client: AsyncClient, db: Database
) -> None:
    await make(db, "baza")
    await make(db, "identic", north_km=0)  # score 1.0
    await make(db, "mediu", north_km=2.5, length_m=12_000, ascent_m=600)  # 0.9 / +20%
    await make(db, "aproape", north_km=5, length_m=11_000)  # 0.8 / +10%
    await make(db, "departe-ok", north_km=10)  # 0.6 / 0%
    await make(db, "prea-departe", north_km=30)
    await make(db, "prea-lung", north_km=1, length_m=13_100)  # +31%
    await make(db, "prea-scurt", north_km=1, length_m=6_900)  # -31%
    await make(db, "urcare-diferita", north_km=1, ascent_m=800)  # +60%
    await make(db, "alta-activitate", north_km=1, activity="mtb")
    await make(db, "retras", north_km=1, status="retired", retired_at=datetime.now(UTC))

    assert await slugs(client, "baza") == ["identic", "mediu", "aproape", "departe-ok"]


@pytest.mark.usefixtures("db")
async def test_limitele_de_lungime_si_urcare_sunt_incluse(
    client: AsyncClient, db: Database
) -> None:
    await make(db, "baza")
    await make(db, "lung-limita", length_m=13_000, ascent_m=700)
    await make(db, "scurt-limita", length_m=7_000, ascent_m=300)
    assert sorted(await slugs(client, "baza")) == ["lung-limita", "scurt-limita"]


@pytest.mark.usefixtures("db")
async def test_urcare_necunoscuta_nu_filtreaza_dupa_urcare(
    client: AsyncClient, db: Database
) -> None:
    await make(db, "baza", ascent_m=None)
    await make(db, "cu-urcare", ascent_m=2_000)
    await make(db, "fara-urcare", ascent_m=None)
    assert sorted(await slugs(client, "baza")) == ["cu-urcare", "fara-urcare"]


@pytest.mark.usefixtures("db")
async def test_urcare_cunoscuta_exclude_traseele_cu_urcare_necunoscuta(
    client: AsyncClient, db: Database
) -> None:
    await make(db, "baza")
    await make(db, "fara-urcare", ascent_m=None)
    assert await slugs(client, "baza") == []


@pytest.mark.usefixtures("db")
async def test_etapele_aceluiasi_parinte_sunt_excluse(client: AsyncClient, db: Database) -> None:
    parent = await make(db, "parinte", length_m=10_000)
    stage = await make(db, "etapa-1", parent_id=parent["_id"])
    await make(db, "etapa-2", parent_id=parent["_id"])
    await make(db, "alt-traseu")
    # The parent and the stages of the same parent are never suggested for a stage ...
    assert await slugs(client, "etapa-1") == ["alt-traseu"]
    # ... and a parent does not suggest its own stages.
    assert await slugs(client, "parinte") == ["alt-traseu"]
    assert stage["parent_id"] == parent["_id"]


@pytest.mark.usefixtures("db")
async def test_maximum_6_rezultate(client: AsyncClient, db: Database) -> None:
    await make(db, "baza")
    for index in range(MAX_ITEMS + 3):
        await make(db, f"alt-{index}", north_km=index)
    result = await slugs(client, "baza")
    assert result == [f"alt-{index}" for index in range(MAX_ITEMS)]


@pytest.mark.usefixtures("db")
async def test_lista_goala_cand_nu_exista_asemanatoare_sau_start(
    client: AsyncClient, db: Database
) -> None:
    await make(db, "singur")
    assert await slugs(client, "singur") == []
    await make(db, "fara-start", start_point=None)
    assert await slugs(client, "fara-start") == []


@pytest.mark.usefixtures("db")
async def test_al_doilea_apel_vine_din_cache(
    client: AsyncClient, db: Database, fake_redis: Any
) -> None:
    base = await make(db, "baza")
    other = await make(db, "alt-traseu", north_km=3)
    first = await slugs(client, "baza")
    assert first == ["alt-traseu"]
    ttl = await fake_redis.ttl(f"similar_trails:{base['_id']}:ro")
    assert 0 < ttl <= CACHE_TTL_S
    await db[m.TRAILS].delete_one({"_id": other["_id"]})
    assert await slugs(client, "baza") == first  # served from Redis, not recomputed


@pytest.mark.usefixtures("db")
async def test_404_si_410(client: AsyncClient, db: Database) -> None:
    missing = await client.get(f"{URL}/{uuid.uuid4().hex}/similar")
    assert missing.status_code == 404
    await make(db, "retras", status="retired", retired_at=datetime.now(UTC))
    gone = await client.get(f"{URL}/retras/similar")
    assert gone.status_code == 410
    assert gone.json()["error"]["code"] == "trail_retired"
