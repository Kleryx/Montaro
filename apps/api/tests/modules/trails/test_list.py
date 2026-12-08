"""GET /api/v1/trails: filters, sorting, cursor pagination, errors and the TrailSummary shape."""

import uuid
from typing import Any

import pytest
from factories import area_factory, poi_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

from .conftest import make_trail

URL = "/api/v1/trails"

pytestmark = pytest.mark.usefixtures("db")


async def slugs(client: AsyncClient, **params: Any) -> list[str]:
    response = await client.get(URL, params=params)
    assert response.status_code == 200, response.text
    return [item["slug"] for item in response.json()["items"]]


async def all_pages(client: AsyncClient, **params: Any) -> list[str]:
    """Every slug, following `next_cursor` page by page."""
    seen: list[str] = []
    cursor = None
    for _ in range(100):
        response = await client.get(
            URL, params={**params, **({"cursor": cursor} if cursor else {})}
        )
        assert response.status_code == 200, response.text
        body = response.json()
        seen += [item["slug"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            return seen
    raise AssertionError("pagination does not end")


# --- shape -----------------------------------------------------------------------------------


async def test_summary_complet(client: AsyncClient, db: Database) -> None:
    area = await area_factory(db, name="Parcul Natural Bucegi")
    trail = await make_trail(
        db,
        slug="complet",
        geom={"type": "MultiLineString", "coordinates": [[[25.46, 45.40], [25.47, 45.41]]]},
        name="Cabana Exemplu – Vârful Exemplu",
        from_name="Cabana Exemplu",
        to_name="Vârful Exemplu",
        marking={"shape": "stripe", "color": "red", "raw": "red:white:red_bar"},
        length_m=9800,
        ascent_m=1150,
        descent_m=120,
        duration_s=15300,
        effort=3,
        sac_scale_max="T2",
        is_loop=False,
    )
    await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": area["_id"]})
    body = (await client.get(URL)).json()
    assert body["total_estimate"] == 1
    assert body["next_cursor"] is None
    assert body["items"] == [
        {
            "id": str(trail["_id"]),
            "slug": "complet",
            "name": "Cabana Exemplu – Vârful Exemplu",
            "from_name": "Cabana Exemplu",
            "to_name": "Vârful Exemplu",
            "ref": None,
            "activity": "hiking",
            "marking": {"shape": "stripe", "color": "red", "raw": "red:white:red_bar"},
            "length_m": 9800,
            "ascent_m": 1150,
            "descent_m": 120,
            "duration_s": 15300,
            "effort": 3,
            "sac_scale_max": "T2",
            "dog_policy": "unknown",
            "is_loop": False,
            "start": {"type": "Point", "coordinates": [25.46, 45.40]},
            "bbox": [25.46, 45.40, 25.47, 45.41],
            "areas": [
                {"id": str(area["_id"]), "kind": "protected_area", "name": "Parcul Natural Bucegi"}
            ],
            "status": "active",
        }
    ]


async def test_valorile_necunoscute_sunt_null(client: AsyncClient, db: Database) -> None:
    await db[m.TRAILS].insert_one(
        m.new_document(
            m.TRAILS,
            slug="minim",
            osm_id=1,
            geom={"type": "MultiLineString", "coordinates": [[[25.4, 45.4], [25.41, 45.41]]]},
            length_m=0,
        )
    )
    item = (await client.get(URL)).json()["items"][0]
    for key in (
        "ascent_m", "descent_m", "duration_s", "effort", "sac_scale_max", "is_loop", "marking",
        "start", "ref", "from_name", "to_name",
    ):  # fmt: skip
        assert item[key] is None, key
    assert item["areas"] == []
    assert item["name"] == "Traseu fără nume"


async def test_numele_de_afisare(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="capete", name=None, from_name="Bușteni", to_name="Babele")
    await make_trail(db, slug="anonim", name=None)
    by_slug = {i["slug"]: i["name"] for i in (await client.get(URL)).json()["items"]}
    assert by_slug == {"capete": "Bușteni – Babele", "anonim": "Traseu fără nume"}
    english = await client.get(URL, headers={"Accept-Language": "en-GB,en;q=0.9"})
    names = {i["slug"]: i["name"] for i in english.json()["items"]}
    assert names["anonim"] == "Unnamed trail"


async def test_traseele_retrase_si_ascunse_nu_apar(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="activ")
    await make_trail(db, slug="retras", status="retired")
    await make_trail(db, slug="ascuns", status="hidden")
    assert await slugs(client) == ["activ"]
    assert (await client.get(URL)).json()["total_estimate"] == 1


# --- filters ---------------------------------------------------------------------------------


async def test_bbox(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="bucegi", lon=25.46, lat=45.40)
    await make_trail(db, slug="fagaras", lon=24.60, lat=45.60)
    assert await slugs(client, bbox="25.3,45.3,25.6,45.5") == ["bucegi"]


async def test_q_fara_diacritice(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="omu", name="Bușteni – Vârful Omu")
    await make_trail(db, slug="altul", name="Sinaia – Piatra Arsă")
    assert await slugs(client, q="varful omu") == ["omu"]
    assert await slugs(client, q="Vârful") == ["omu"]


async def test_q_cauta_in_ref_si_capete(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="ref", name="Traseu A", ref="BV-12")
    await make_trail(db, slug="capat", name="Traseu B", to_name="Șaua Strunga")
    await make_trail(db, slug="nimic", name="Traseu C")
    assert await slugs(client, q="bv 12") == ["ref"]
    assert await slugs(client, q="saua strunga") == ["capat"]


async def test_q_relevanta(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="contine", name="Drumul spre Omu")
    await make_trail(db, slug="exact", name="Omu")
    await make_trail(db, slug="prefix", name="Omu – Bran")
    await make_trail(db, slug="capat", name="Traseu X", to_name="Omu")
    assert await slugs(client, q="omu") == ["exact", "prefix", "contine", "capat"]


async def test_activity(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="drumetie")
    await make_trail(db, slug="bicicleta", activity="mtb")
    assert await slugs(client) == ["drumetie"]
    assert await slugs(client, activity="mtb") == ["bicicleta"]


async def test_lungime(client: AsyncClient, db: Database) -> None:
    for slug, length in (("scurt", 1000), ("mediu", 5000), ("lung", 20000)):
        await make_trail(db, slug=slug, name=slug, length_m=length)
    assert await slugs(client, length_min=2000, length_max=10000) == ["mediu"]
    assert await slugs(client, length_min=5000, sort="length_asc") == ["mediu", "lung"]


async def test_urcare(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="plat", name="a", ascent_m=50)
    await make_trail(db, slug="abrupt", name="b", ascent_m=1200)
    await make_trail(db, slug="necunoscut", name="c")
    assert await slugs(client, ascent_min=1000) == ["abrupt"]
    assert await slugs(client, ascent_max=100) == ["plat"]


async def test_durata_maxima(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="rapid", name="a", duration_s=3600)
    await make_trail(db, slug="lent", name="b", duration_s=36000)
    await make_trail(db, slug="necunoscut", name="c")
    assert await slugs(client, duration_max=7200) == ["rapid"]


async def test_efort_repetabil(client: AsyncClient, db: Database) -> None:
    for level in (1, 2, 3, 4):
        await make_trail(db, slug=f"efort-{level}", name=str(level), effort=level)
    response = await client.get(URL, params=[("effort", 1), ("effort", 3)])
    assert [i["slug"] for i in response.json()["items"]] == ["efort-1", "efort-3"]


async def test_sac_max(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="t2", name="a", sac_scale_max="T2")
    await make_trail(db, slug="t3", name="b", sac_scale_max="T3")
    await make_trail(db, slug="t5", name="c", sac_scale_max="T5")
    await make_trail(db, slug="necunoscut", name="d")
    assert await slugs(client, sac_max="T3") == ["t2", "t3", "necunoscut"]
    assert await slugs(client, sac_max="T3", include_unknown="false") == ["t2", "t3"]


async def test_marcaj(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="banda-rosie", name="a", marking={"shape": "stripe", "color": "red"})
    await make_trail(db, slug="cruce-rosie", name="b", marking={"shape": "cross", "color": "red"})
    await make_trail(
        db, slug="banda-albastra", name="c", marking={"shape": "stripe", "color": "blue"}
    )
    await make_trail(db, slug="fara-marcaj", name="d")
    assert await slugs(client, marking_shape="stripe") == ["banda-rosie", "banda-albastra"]
    assert await slugs(client, marking_color="red") == ["banda-rosie", "cruce-rosie"]
    response = await client.get(
        URL,
        params=[("marking_color", "red"), ("marking_color", "blue"), ("marking_shape", "stripe")],
    )
    assert [i["slug"] for i in response.json()["items"]] == ["banda-rosie", "banda-albastra"]


async def test_zona(client: AsyncClient, db: Database) -> None:
    area = await area_factory(db)
    inside = await make_trail(db, slug="in-zona")
    await make_trail(db, slug="in-afara")
    await db[m.TRAIL_AREAS].insert_one({"trail_id": inside["_id"], "area_id": area["_id"]})
    assert await slugs(client, area_id=str(area["_id"])) == ["in-zona"]
    assert await slugs(client, area_id=str(uuid.uuid4())) == []


async def test_circuit(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="circuit", name="a", is_loop=True)
    await make_trail(db, slug="liniar", name="b", is_loop=False)
    await make_trail(db, slug="necunoscut", name="c")
    assert await slugs(client, loop="true") == ["circuit"]
    assert await slugs(client, loop="false") == ["liniar"]


async def _near_poi(db: Database, trail: Document, category: str, distance_m: int) -> None:
    poi = await poi_factory(db, category=category, name=category)
    await db[m.TRAIL_POIS].insert_one(
        {
            "trail_id": trail["_id"],
            "poi_id": poi["_id"],
            "distance_along_m": 500,
            "distance_from_trail_m": distance_m,
        }
    )


async def test_cabana_si_apa(client: AsyncClient, db: Database) -> None:
    cabana = await make_trail(db, slug="cabana", name="a")
    refugiu = await make_trail(db, slug="refugiu", name="b")
    izvor = await make_trail(db, slug="izvor", name="c")
    departe = await make_trail(db, slug="departe", name="d")
    await make_trail(db, slug="nimic", name="e")
    await _near_poi(db, cabana, "alpine_hut", 40)
    await _near_poi(db, refugiu, "shelter", 100)
    await _near_poi(db, izvor, "spring", 10)
    await _near_poi(db, departe, "alpine_hut", 101)
    await _near_poi(db, izvor, "drinking_water", 20)
    await _near_poi(db, cabana, "spring", 90)
    assert await slugs(client, has_hut="true") == ["cabana", "refugiu"]
    assert await slugs(client, has_water="true") == ["cabana", "izvor"]
    assert await slugs(client, has_hut="true", has_water="true") == ["cabana"]


async def test_combinatie_bbox_efort_culoare(client: AsyncClient, db: Database) -> None:
    red = {"shape": "stripe", "color": "red"}
    await make_trail(db, slug="potrivit", name="a", effort=2, marking=red)
    await make_trail(db, slug="alt-efort", name="b", effort=4, marking=red)
    await make_trail(
        db, slug="alta-culoare", name="c", effort=2, marking={"shape": "dot", "color": "blue"}
    )
    await make_trail(db, slug="departe", name="d", effort=2, marking=red, lon=24.6, lat=45.6)
    params = [
        ("bbox", "25.3,45.3,25.6,45.5"),
        ("effort", 2),
        ("effort", 3),
        ("marking_color", "red"),
    ]
    response = await client.get(URL, params=params)
    assert [i["slug"] for i in response.json()["items"]] == ["potrivit"]
    assert response.json()["total_estimate"] == 1


# --- sorting and pagination ------------------------------------------------------------------


async def test_sortare_dupa_lungime_cu_necunoscute_la_final(
    client: AsyncClient, db: Database
) -> None:
    await make_trail(db, slug="mediu", length_m=5000)
    await make_trail(db, slug="scurt", length_m=1000)
    await make_trail(db, slug="lung", length_m=9000)
    await make_trail(db, slug="fara-urcare", length_m=3000)
    assert await slugs(client, sort="length_asc") == ["scurt", "fara-urcare", "mediu", "lung"]
    assert await slugs(client, sort="length_desc") == ["lung", "mediu", "fara-urcare", "scurt"]


async def test_sortare_dupa_urcare(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="mult", ascent_m=900)
    await make_trail(db, slug="putin", ascent_m=100)
    await make_trail(db, slug="necunoscut")
    assert await slugs(client, sort="ascent_asc") == ["putin", "mult", "necunoscut"]
    assert await slugs(client, sort="ascent_desc") == ["mult", "putin", "necunoscut"]


async def test_sortare_dupa_distanta(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="departe", lon=25.60, lat=45.40)
    await make_trail(db, slug="aproape", lon=25.47, lat=45.40)
    await make_trail(db, slug="mijloc", lon=25.52, lat=45.40)
    assert await slugs(client, sort="distance", near="25.46,45.40") == [
        "aproape",
        "mijloc",
        "departe",
    ]


@pytest.mark.parametrize(
    ("sort", "extra"),
    [
        ("relevance", {}),
        ("relevance", {"q": "traseu"}),
        ("length_asc", {}),
        ("length_desc", {}),
        ("ascent_asc", {}),
        ("ascent_desc", {}),
        ("distance", {"near": "25.40,45.40"}),
    ],
)
async def test_paginarea_nu_sare_si_nu_repeta(
    client: AsyncClient, db: Database, sort: str, extra: dict[str, str]
) -> None:
    # Duplicate values on purpose, so the order depends on the `_id` tie-breaker too.
    for i in range(23):
        await make_trail(
            db,
            slug=f"t-{i:02d}",
            name=None if i % 7 == 0 else f"Traseu {i % 5}",
            length_m=1000 * (i % 4),
            ascent_m=None if i % 3 == 0 else 100 * (i % 6),
            lon=25.40 + 0.01 * (i % 5),
        )
    expected = await slugs(client, sort=sort, limit=100, **extra)
    # With `q`, the four unnamed trails do not match.
    assert len(expected) == (19 if "q" in extra else 23)
    assert len(set(expected)) == len(expected)
    paged = await all_pages(client, sort=sort, limit=5, **extra)
    assert paged == expected


async def test_limit(client: AsyncClient, db: Database) -> None:
    for i in range(3):
        await make_trail(db, slug=f"t-{i}", name=str(i))
    body = (await client.get(URL, params={"limit": 2})).json()
    assert len(body["items"]) == 2
    assert body["next_cursor"]
    assert body["total_estimate"] == 3


# --- errors ----------------------------------------------------------------------------------


async def test_bbox_prea_mare(client: AsyncClient) -> None:
    response = await client.get(URL, params={"bbox": "24.0,45.0,26.5,45.5"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "bbox_too_large"
    assert set(response.json()["error"]) == {"code", "message", "details"}


async def test_distanta_fara_near(client: AsyncClient) -> None:
    response = await client.get(URL, params={"sort": "distance"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "near_required"


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"bbox": "25,45,26"}, "bbox"),
        ({"bbox": "26,45,25,46"}, "bbox"),
        ({"near": "abc"}, "near"),
        ({"q": "a"}, "q"),
        ({"effort": "5"}, "effort"),
        ({"sac_max": "T7"}, "sac_max"),
        ({"marking_color": "green"}, "marking_color"),
        ({"activity": "zbor"}, "activity"),
        ({"length_min": "-1"}, "length_min"),
        ({"limit": "101"}, "limit"),
        ({"cursor": "nu-e-cursor"}, "cursor"),
        ({"sort": "random"}, "sort"),
    ],
)
async def test_validation_error(client: AsyncClient, params: dict[str, str], field: str) -> None:
    response = await client.get(URL, params=params)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert field in {f["field"].split(".")[0] for f in error["details"]["fields"]}


async def test_cursor_de_la_alta_sortare_e_refuzat(client: AsyncClient, db: Database) -> None:
    for i in range(3):
        await make_trail(db, slug=f"t-{i}", name=f"Traseu {i}", length_m=100 * i)
    relevance = (await client.get(URL, params={"limit": 1, "q": "traseu"})).json()
    cursor = relevance["next_cursor"]
    assert cursor
    # A relevance cursor with `q` has three keys; the length sort expects two.
    response = await client.get(URL, params={"limit": 1, "sort": "length_asc", "cursor": cursor})
    assert response.status_code == 422
    assert response.json()["error"]["details"]["fields"] == [
        {"field": "cursor", "issue": "invalid"}
    ]


# --- shared service helpers ------------------------------------------------------------------


async def test_get_active_trail_by_slug(db: Database) -> None:
    from datetime import UTC, datetime

    from montaro_api.core.errors import AppError
    from montaro_api.modules.trails.service import get_active_trail_by_slug

    active = await make_trail(db, slug="activ")
    assert (await get_active_trail_by_slug(db, "activ"))["_id"] == active["_id"]

    await make_trail(db, slug="ascuns", status="hidden")
    for slug in ("ascuns", "nu-exista"):
        with pytest.raises(AppError) as missing:
            await get_active_trail_by_slug(db, slug)
        assert (missing.value.status, missing.value.code) == (404, "not_found")

    retired = await make_trail(
        db,
        slug="retras",
        name="Traseu vechi",
        status="retired",
        retired_at=datetime(2026, 5, 1, 12, 0, tzinfo=UTC),
    )
    with pytest.raises(AppError) as gone:
        await get_active_trail_by_slug(db, "retras")
    assert (gone.value.status, gone.value.code) == (410, "trail_retired")
    assert gone.value.details == {
        "retired_at": "2026-05-01T12:00:00Z",
        "name": "Traseu vechi",
        "osm_url": f"https://www.openstreetmap.org/relation/{retired['osm_id']}",
    }
