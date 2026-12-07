"""POST /api/v1/routing/route with GraphHopper simulated by respx."""

import json
from typing import Any

import pytest
import respx
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.modules.routing.service import overlapping_trails
from montaro_geo.elevation import ascent_descent  # type: ignore[import-untyped,unused-ignore]
from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]

from .conftest import COORDS, GEOD, ROUTE_URL, SEGMENTS, URL, WAYPOINTS, body, gh_answer, use_trails

pytestmark = pytest.mark.usefixtures("fake_db")


def total() -> float:
    return sum(SEGMENTS)


async def test_statistici_geometrie_si_atribuire(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        response = await client.post(URL, json=body())
    assert response.status_code == 200
    data = response.json()
    assert data["geometry"] == {"type": "LineString", "coordinates": COORDS}
    stats = data["stats"]
    assert stats["length_m"] == round(total())
    ascent, descent = ascent_descent([c[2] for c in COORDS])
    assert (stats["ascent_m"], stats["descent_m"]) == (280, 30) == (round(ascent), round(descent))
    assert (stats["min_ele_m"], stats["max_ele_m"]) == (1250, 1500)
    assert data["attribution"] == ["© OpenStreetMap contributors", "GraphHopper"]


async def test_durata_drumetiei_este_din_33466(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body())).json()
    expected = din33466_duration_s(total(), 280, 30)
    assert data["stats"]["duration_s"] == expected
    assert data["stats"]["duration_s"] != 5400  # not GraphHopper's time (5 400 000 ms)


async def test_durata_alergarii_este_null(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body(profile="running"))).json()
    assert data["stats"]["duration_s"] is None
    assert all(leg["duration_s"] is None for leg in data["legs"])


@pytest.mark.parametrize("profile", ["mtb", "bicycle"])
async def test_durata_mtb_si_bicicleta_este_timpul_graphhopper(
    client: AsyncClient, profile: str
) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body(profile=profile))).json()
    assert data["stats"]["duration_s"] == 5400
    assert all(leg["duration_s"] is None for leg in data["legs"])  # not split by guesswork


async def test_suprafetele_sunt_mapate(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body())).json()
    assert data["surfaces"] == [
        {"type": "paved", "length_m": round(SEGMENTS[0] + SEGMENTS[1])},  # asphalt
        {"type": "unpaved", "length_m": round(SEGMENTS[2])},  # gravel
        {"type": "path", "length_m": round(SEGMENTS[3])},  # no surface, PATH
        {"type": "unknown", "length_m": round(SEGMENTS[4])},  # no surface, RESIDENTIAL
    ]


async def test_scara_sac_este_mapata(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body())).json()
    assert data["sac_scale"] == [
        {"value": "T2", "length_m": round(SEGMENTS[0])},
        {"value": "T3", "length_m": round(SEGMENTS[3] + SEGMENTS[4])},
        {"value": "unknown", "length_m": round(SEGMENTS[1] + SEGMENTS[2])},  # rating 0
    ]


async def test_etapele_si_punctele_alipite(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body())).json()
    first, second = data["legs"]
    assert first["length_m"] == round(SEGMENTS[0] + SEGMENTS[1])
    assert second["length_m"] == round(sum(SEGMENTS[2:]))
    assert first["duration_s"] == din33466_duration_s(sum(SEGMENTS[:2]), 130, 0)
    snapped = data["waypoints_snapped"]
    assert len(snapped) == 3
    expected = GEOD.inv(WAYPOINTS[0]["lon"], WAYPOINTS[0]["lat"], 25.4571, 45.4041)[2]
    assert snapped[0]["snap_distance_m"] == round(expected) > 0
    assert snapped[1]["snap_distance_m"] == 0


async def test_fara_altitudini_valorile_sunt_necunoscute(client: AsyncClient) -> None:
    flat = {"type": "LineString", "coordinates": [c[:2] for c in COORDS]}
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(points=flat))
        stats = (await client.post(URL, json=body())).json()["stats"]
    assert stats["ascent_m"] is None and stats["descent_m"] is None
    assert stats["min_ele_m"] is None and stats["max_ele_m"] is None
    assert stats["duration_s"] is None  # DIN 33466 needs the ascent: never 0 or a guess


async def test_cererea_catre_graphhopper(client: AsyncClient) -> None:
    with respx.mock:
        gh = respx.post(ROUTE_URL).respond(json=gh_answer())
        await client.post(URL, json=body())
        sent: dict[str, Any] = json.loads(gh.calls.last.request.content)
    assert sent["profile"] == "hike"
    assert sent["points"] == [[w["lon"], w["lat"]] for w in WAYPOINTS]
    assert sent["points_encoded"] is False and sent["elevation"] is True
    assert sent["instructions"] is False and sent["ch.disable"] is True
    assert sent["details"] == ["surface", "hike_rating", "road_class"]
    assert sent["custom_model"]["priority"] == [
        {"if": "foot_network == MISSING", "multiply_by": 0.6},
        {
            "if": "road_class == PRIMARY || road_class == SECONDARY || "
            "road_class == TERTIARY || road_class == TRUNK",
            "multiply_by": 0.3,
        },
    ]


@pytest.mark.parametrize(
    ("options", "expected"),
    [
        ({"prefer_marked": False}, ["road_class"]),
        ({"avoid_roads": False}, ["foot_network"]),
    ],
)
async def test_optiunile_se_pot_opri(
    client: AsyncClient, options: dict[str, bool], expected: list[str]
) -> None:
    with respx.mock:
        gh = respx.post(ROUTE_URL).respond(json=gh_answer())
        await client.post(URL, json=body(options=options))
        sent = json.loads(gh.calls.last.request.content)
    conditions = [rule["if"] for rule in sent["custom_model"]["priority"]]
    assert len(conditions) == 1 and expected[0] in conditions[0]


async def test_fara_optiuni_nu_trimite_model(client: AsyncClient) -> None:
    with respx.mock:
        gh = respx.post(ROUTE_URL).respond(json=gh_answer())
        await client.post(URL, json=body(options={"prefer_marked": False, "avoid_roads": False}))
        sent = json.loads(gh.calls.last.request.content)
    assert "custom_model" not in sent


@pytest.mark.parametrize(
    ("profile", "gh_profile"),
    [("hiking", "hike"), ("running", "run"), ("mtb", "mtb"), ("bicycle", "bike")],
)
async def test_profilele(client: AsyncClient, profile: str, gh_profile: str) -> None:
    with respx.mock:
        gh = respx.post(ROUTE_URL).respond(json=gh_answer())
        await client.post(URL, json=body(profile=profile))
        assert json.loads(gh.calls.last.request.content)["profile"] == gh_profile


# --- trails_used -----------------------------------------------------------------------------


def trail(slug: str, line: list[list[float]], **fields: Any) -> dict[str, Any]:
    return {
        "slug": slug,
        "name": slug.title(),
        "geom": {"type": "MultiLineString", "coordinates": [line]},
        "marking": {"shape": "stripe", "color": "red", "raw": "red:white:red_stripe"},
        **fields,
    }


def along(fraction: float) -> list[float]:
    """The point at `fraction` of the first segment."""
    a, b = COORDS[0], COORDS[1]
    return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]


def test_traseul_folosit_si_suprapunerea_sub_200_m() -> None:
    short = trail("scurt", [COORDS[0][:2], along(150 / SEGMENTS[0])])
    long = trail("lung", [c[:2] for c in COORDS], marking=None, name=None)
    shifted = trail("alaturi", [[c[0] + 0.002, c[1]] for c in COORDS])  # ~150 m away
    used = overlapping_trails(COORDS, [short, shifted, long])
    assert [u.slug for u in used] == ["lung"]
    assert used[0].marking.shape == "unknown" and used[0].marking.color == "unknown"
    assert used[0].name is None
    assert abs(used[0].length_m - total()) < 5  # the whole route is on this trail


def test_suprapunere_exact_peste_prag() -> None:
    enough = trail("destul", [COORDS[0][:2], along(250 / SEGMENTS[0])])
    used = overlapping_trails(COORDS, [enough])
    assert [u.slug for u in used] == ["destul"]
    assert 245 <= used[0].length_m <= 255


async def test_traseele_folosite_in_raspuns(client: AsyncClient, app: FastAPI) -> None:
    fake = use_trails(
        app,
        [
            trail("traseu-rosu", [c[:2] for c in COORDS]),
            trail("scurt", [COORDS[0][:2], along(150 / SEGMENTS[0])]),
        ],
    )
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body())).json()
    assert [t["slug"] for t in data["trails_used"]] == ["traseu-rosu"]
    assert data["trails_used"][0]["marking"] == {"shape": "stripe", "color": "red"}
    assert fake.trails.queries[0]["status"] == "active"
