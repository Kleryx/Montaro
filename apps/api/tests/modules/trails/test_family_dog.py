"""Filters `family=true` and `dog=allowed`, and the `dog_policy` of the trail summary."""

from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

from .conftest import make_trail

URL = "/api/v1/trails"

pytestmark = pytest.mark.usefixtures("db")

OK: dict[str, Any] = {"length_m": 6000, "ascent_m": 300, "sac_scale_max": "T1", "effort": 2}


async def slugs(client: AsyncClient, **params: Any) -> list[str]:
    response = await client.get(URL, params=params)
    assert response.status_code == 200, response.text
    return sorted(item["slug"] for item in response.json()["items"])


async def link_way(db: Database, trail: Document, way_id: int, **tags: str) -> None:
    await db[m.TRAIL_WAYS].insert_one(
        {
            "_id": way_id,
            "geom": {"type": "LineString", "coordinates": [[25.4, 45.4], [25.41, 45.41]]},
            "tags": tags,
        }
    )
    await db[m.TRAIL_WAY_MEMBERS].insert_one(
        {
            "trail_id": trail["_id"],
            "sequence": way_id,
            "way_id": way_id,
            "role": "",
            "reversed": False,
        }
    )


async def test_family_exclude_lung_urcare_mare_sac_t3_si_valori_necunoscute(
    client: AsyncClient, db: Database
) -> None:
    await make_trail(db, slug="potrivit", **OK)
    await make_trail(db, slug="limita", length_m=8000, ascent_m=400, sac_scale_max="T2", effort=2)
    await make_trail(db, slug="lung-9km", **{**OK, "length_m": 9000})
    await make_trail(db, slug="urcare-mare", **{**OK, "ascent_m": 401})
    await make_trail(db, slug="sac-t3", **{**OK, "sac_scale_max": "T3"})
    await make_trail(db, slug="efort-3", **{**OK, "effort": 3})
    for field in ("ascent_m", "sac_scale_max", "effort"):  # `length_m` is required by the schema
        trail = await make_trail(db, slug=f"fara-{field}", **OK)
        await db[m.TRAILS].update_one({"_id": trail["_id"]}, {"$unset": {field: ""}})
    assert await slugs(client) != ["limita", "potrivit"]  # without the filter all are listed
    assert await slugs(client, family="true") == ["limita", "potrivit"]
    assert await slugs(client, family="false") == await slugs(client)


async def test_family_se_combina_cu_celelalte_filtre(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="a", **OK)
    await make_trail(db, slug="b", **{**OK, "length_m": 3000})
    assert await slugs(client, family="true", length_max=4000) == ["b"]


async def test_dog_allowed_exclude_traseul_cu_o_singura_poteca_dog_no(
    client: AsyncClient, db: Database
) -> None:
    clean = await make_trail(db, slug="curat")
    await link_way(db, clean, 1, highway="path", dog="yes")
    mixed = await make_trail(db, slug="o-poteca-interzisa")
    await link_way(db, mixed, 2, highway="path")
    await link_way(db, mixed, 3, highway="path", dog="no")
    await make_trail(db, slug="relatie-interzisa", tags={"dog": "no"})
    await make_trail(db, slug="fara-date")
    await make_trail(db, slug="in-lesa", tags={"dog": "leashed"})
    assert await slugs(client, dog="allowed") == ["curat", "fara-date", "in-lesa"]
    assert len(await slugs(client)) == 5


async def test_dog_valoare_necunoscuta_e_refuzata(client: AsyncClient) -> None:
    assert (await client.get(URL, params={"dog": "forbidden"})).status_code == 422


@pytest.mark.parametrize(
    ("tags", "expected"),
    [
        ({"dog": "yes"}, "allowed"),
        ({"dog": "leashed"}, "leashed"),
        ({"dog": "no"}, "forbidden"),
        ({}, "unknown"),
        ({"dog": "designated"}, "unknown"),
    ],
)
async def test_dog_policy_din_eticheta_relatiei(
    client: AsyncClient, db: Database, tags: dict[str, str], expected: str
) -> None:
    await make_trail(db, slug="t", tags=tags)
    item = (await client.get(URL)).json()["items"][0]
    assert item["dog_policy"] == expected


async def test_dog_policy_forbidden_cand_o_poteca_are_dog_no(
    client: AsyncClient, db: Database
) -> None:
    trail = await make_trail(db, slug="t", tags={"dog": "yes"})
    await link_way(db, trail, 10, highway="path", dog="no")
    item = (await client.get(URL)).json()["items"][0]
    assert item["dog_policy"] == "forbidden"


async def test_dog_policy_fara_etichete_e_unknown(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="t")
    await link_way(db, trail, 11, highway="path")
    item = (await client.get(URL)).json()["items"][0]
    assert item["dog_policy"] == "unknown"
