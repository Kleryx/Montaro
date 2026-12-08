"""Filter `wheelchair=true` and the `accessibility` block of the trail detail."""

from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.trails.accessibility import parse_incline

from .conftest import make_trail

URL = "/api/v1/trails"
GOOD: dict[str, str] = {"highway": "path", "surface": "asphalt", "smoothness": "good"}

pytestmark = pytest.mark.usefixtures("db")

_next_way = iter(range(1, 10_000))


async def slugs(client: AsyncClient, **params: Any) -> list[str]:
    response = await client.get(URL, params=params)
    assert response.status_code == 200, response.text
    return sorted(item["slug"] for item in response.json()["items"])


async def link_way(db: Database, trail: Document, length_deg: float = 0.01, **tags: str) -> None:
    """One section of the trail, `length_deg` degrees of latitude long (about 1.1 km at 0.01)."""
    way_id = next(_next_way)
    await db[m.TRAIL_WAYS].insert_one(
        {
            "_id": way_id,
            "geom": {
                "type": "LineString",
                "coordinates": [[25.4, 45.4], [25.4, 45.4 + length_deg]],
            },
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


async def detail(client: AsyncClient, slug: str) -> dict[str, Any]:
    response = await client.get(f"{URL}/{slug}")
    assert response.status_code == 200, response.text
    accessibility: dict[str, Any] = response.json()["accessibility"]
    return accessibility


async def test_filtrul_pastreaza_doar_traseele_cu_toate_etichetele(
    client: AsyncClient, db: Database
) -> None:
    paved = await make_trail(db, slug="asfalt")
    await link_way(db, paved, **GOOD)
    await link_way(db, paved, **{**GOOD, "surface": "fine_gravel", "incline": "6%"})
    yes_ways = await make_trail(db, slug="poteci-yes")
    await link_way(db, yes_ways, highway="path", wheelchair="yes")
    await make_trail(db, slug="relatie-yes", tags={"wheelchair": "yes"})
    await make_trail(db, slug="fara-poteci")
    await link_way(
        db, await make_trail(db, slug="fara-smoothness"), highway="path", surface="asphalt"
    )
    await link_way(db, await make_trail(db, slug="fara-surface"), highway="path", smoothness="good")
    await link_way(db, await make_trail(db, slug="suprafata-rea"), **{**GOOD, "surface": "gravel"})
    await link_way(db, await make_trail(db, slug="smoothness-rea"), **{**GOOD, "smoothness": "bad"})
    await link_way(db, await make_trail(db, slug="trepte"), **{**GOOD, "highway": "steps"})
    await link_way(db, await make_trail(db, slug="panta-mare"), **{**GOOD, "incline": "9%"})
    await link_way(db, await make_trail(db, slug="panta-text"), **{**GOOD, "incline": "up"})
    mixed = await make_trail(db, slug="o-poteca-slaba")
    await link_way(db, mixed, **GOOD)
    await link_way(db, mixed, highway="path", surface="asphalt")
    assert await slugs(client, wheelchair="true") == ["asfalt", "poteci-yes", "relatie-yes"]
    assert len(await slugs(client)) == 12
    assert len(await slugs(client, wheelchair="false")) == 12


async def test_o_singura_poteca_fara_smoothness_exclude_traseul(
    client: AsyncClient, db: Database
) -> None:
    trail = await make_trail(db, slug="o-poteca")
    await link_way(db, trail, highway="path", surface="paved")
    assert await slugs(client, wheelchair="true") == []


async def test_filtrul_se_combina_cu_celelalte(client: AsyncClient, db: Database) -> None:
    short = await make_trail(db, slug="scurt", length_m=2000)
    long_ = await make_trail(db, slug="lung", length_m=9000)
    await link_way(db, short, **GOOD)
    await link_way(db, long_, **GOOD)
    assert await slugs(client, wheelchair="true", length_max=3000) == ["scurt"]


async def test_accessibility_calculeaza_lungimile_pe_suprafete_si_treptele(
    client: AsyncClient, db: Database
) -> None:
    trail = await make_trail(db, slug="detaliu")
    await link_way(db, trail, 0.01, highway="path", surface="asphalt", smoothness="good")
    await link_way(db, trail, 0.02, highway="path", surface="asphalt", smoothness="excellent")
    await link_way(db, trail, 0.01, highway="steps", surface="gravel", incline="-12%")
    await link_way(db, trail, 0.01, highway="path", incline="5")
    block = await detail(client, "detaliu")
    surfaces = {item["value"]: item["length_m"] for item in block["surfaces"]}
    assert set(surfaces) == {"asphalt", "gravel", "unknown"}
    assert 3300 <= surfaces["asphalt"] <= 3400  # 0.03 degrees of latitude
    assert 1100 <= surfaces["gravel"] <= 1120
    assert block["surfaces"][0]["value"] == "asphalt"  # longest first, unknown last
    assert block["surfaces"][-1]["value"] == "unknown"
    smoothness = {item["value"] for item in block["smoothness"]}
    assert smoothness == {"good", "excellent", "unknown"}
    assert block["has_steps"] is True
    assert block["max_incline_pct"] == 12.0
    assert block["wheelchair"] == "unknown"


async def test_accessibility_fara_date_e_necunoscuta(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="gol")
    assert await detail(client, "gol") == {
        "wheelchair": "unknown",
        "surfaces": [],
        "smoothness": [],
        "max_incline_pct": None,
        "has_steps": None,
    }


async def test_accessibility_has_steps_false_doar_cand_toate_au_highway(
    client: AsyncClient, db: Database
) -> None:
    known = await make_trail(db, slug="cunoscut")
    await link_way(db, known, highway="path")
    partial = await make_trail(db, slug="partial")
    await link_way(db, partial, highway="path")
    await link_way(db, partial)
    assert (await detail(client, "cunoscut"))["has_steps"] is False
    assert (await detail(client, "partial"))["has_steps"] is None


async def test_accessibility_wheelchair_din_relatie_sau_din_poteci(
    client: AsyncClient, db: Database
) -> None:
    await make_trail(db, slug="relatie", tags={"wheelchair": "limited"})
    all_yes = await make_trail(db, slug="toate-yes")
    await link_way(db, all_yes, wheelchair="yes")
    await link_way(db, all_yes, wheelchair="yes")
    some_no = await make_trail(db, slug="una-no")
    await link_way(db, some_no, wheelchair="yes")
    await link_way(db, some_no, wheelchair="no")
    half = await make_trail(db, slug="jumatate")
    await link_way(db, half, wheelchair="yes")
    await link_way(db, half)
    assert (await detail(client, "relatie"))["wheelchair"] == "limited"
    assert (await detail(client, "toate-yes"))["wheelchair"] == "yes"
    assert (await detail(client, "una-no"))["wheelchair"] == "no"
    assert (await detail(client, "jumatate"))["wheelchair"] == "unknown"


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("6%", 6.0),
        ("6", 6.0),
        ("-6.5 %", 6.5),
        ("12%", 12.0),
        ("up", None),
        ("", None),
        (None, None),
    ],
)
def test_parse_incline(value: str | None, expected: float | None) -> None:
    assert parse_incline(value) == expected
