"""GET /api/v1/trails/{slug}/gpx: valid GPX 1.1, one segment per part, POIs, attribution."""

import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from factories import poi_factory
from httpx import AsyncClient
from lxml import etree
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.trail_gpx.service import (
    attachment_name,
    build_trail_gpx,
    lines_of,
    oriented,
)
from montaro_api.modules.trail_profile.service import ProfileData

from .conftest import GEOMETRY, PART_A, PART_B, make_profile, make_trail

SCHEMA = etree.XMLSchema(
    etree.parse(str(Path(__file__).parents[1] / "gpx" / "gpx-1.1.xsd"))  # noqa: S320
)
NS = {"g": "http://www.topografix.com/GPX/1/1"}
URL = "/api/v1/trails"

TRAIL: Document = {
    "_id": uuid.uuid4(),
    "slug": "bucegi-omu",
    "name": "Bușteni – Cabana Omu",
    "geom": GEOMETRY,
}
DATA = ProfileData(
    20,
    [0.0, 100.0, 200.0, 300.0, 400.0, 500.0],
    [1000.0, 1100.0, 1200.0, 1300.0, 1400.0, 1500.0],
    [(0, 2), (3, 5)],
)
WAYPOINTS = [
    {"name": "Vârf", "category": "peak", "lon": 25.52, "lat": 45.41, "ele_m": 2100, "along": 900},
    {"name": "Cabană", "category": "alpine_hut", "lon": 25.46, "lat": 45.40, "ele_m": None,
     "along": 100},
    {"name": None, "category": "spring", "lon": 25.51, "lat": 45.41, "ele_m": None, "along": 500},
]  # fmt: skip


def parse(xml: str) -> Any:
    doc = etree.fromstring(xml.encode("utf-8"))
    SCHEMA.assertValid(doc)
    return doc


def segments(doc: Any) -> list[list[Any]]:
    return [seg.findall("g:trkpt", NS) for seg in doc.findall("g:trk/g:trkseg", NS)]


# --- pure functions: no database needed ------------------------------------------------------


def test_gpx_valid_cu_un_trkseg_pe_portiune() -> None:
    doc = parse(build_trail_gpx(TRAIL, "forward", DATA, WAYPOINTS))
    assert doc.get("version") == "1.1"
    parts = segments(doc)
    assert len(parts) == 2  # the gap is not bridged
    assert [(p.get("lon"), p.get("lat")) for p in parts[0]] == [
        ("25.45", "45.4"),
        ("25.46", "45.4"),
        ("25.47", "45.4"),
    ]
    assert parts[1][0].get("lon") == "25.5"
    assert len(doc.findall("g:trk", NS)) == 1


def test_atribuire_odbl_si_link_catre_pagina_traseului() -> None:
    doc = parse(build_trail_gpx(TRAIL, "forward", DATA, []))
    assert doc.find("g:metadata/g:name", NS).text == "Bușteni – Cabana Omu"
    copyright_ = doc.find("g:metadata/g:copyright", NS)
    assert copyright_.get("author") == "OpenStreetMap contributors"
    assert copyright_.find("g:license", NS).text == "https://opendatacommons.org/licenses/odbl/"
    description = doc.find("g:metadata/g:desc", NS).text
    assert "© OpenStreetMap contributors" in description
    assert "Copernicus DEM" in description
    assert doc.find("g:metadata/g:link", NS).get("href").endswith("/trails/bucegi-omu")


def test_altitudinile_vin_din_profil_pe_distanta_cumulata() -> None:
    doc = parse(build_trail_gpx(TRAIL, "forward", DATA, []))
    first, second = segments(doc)
    elevations = [float(p.findtext("g:ele", namespaces=NS)) for p in first]
    assert elevations[0] == 1000.0
    assert elevations == sorted(elevations)
    # Each part starts at the profile distance where that part starts.
    assert float(second[0].findtext("g:ele", namespaces=NS)) == 1300.0
    assert float(second[-1].findtext("g:ele", namespaces=NS)) == 1500.0


def test_fara_profil_nu_exista_ele() -> None:
    doc = parse(build_trail_gpx(TRAIL, "forward", None, []))
    assert doc.findall(".//g:trkpt/g:ele", NS) == []
    assert "Copernicus" not in doc.find("g:metadata/g:desc", NS).text


def test_invers_oglindeste_portiunile_si_punctele() -> None:
    doc = parse(build_trail_gpx(TRAIL, "reverse", DATA, []))
    first, second = segments(doc)
    assert [(p.get("lon"), p.get("lat")) for p in first] == [
        ("25.52", "45.41"),
        ("25.51", "45.41"),
        ("25.5", "45.41"),
    ]
    assert [p.get("lon") for p in second] == ["25.47", "25.46", "25.45"]
    assert float(first[0].findtext("g:ele", namespaces=NS)) == 1500.0  # the walk starts high
    assert float(second[-1].findtext("g:ele", namespaces=NS)) == 1000.0


def test_waypoint_uri_corespund_poi_urilor() -> None:
    doc = parse(build_trail_gpx(TRAIL, "forward", DATA, WAYPOINTS))
    wpts = doc.findall("g:wpt", NS)
    assert [w.findtext("g:name", namespaces=NS) for w in wpts] == ["Cabană", None, "Vârf"]
    assert [w.findtext("g:type", namespaces=NS) for w in wpts] == ["alpine_hut", "spring", "peak"]
    assert wpts[2].findtext("g:ele", namespaces=NS) == "2100"
    assert (wpts[0].get("lon"), wpts[0].get("lat")) == ("25.46", "45.4")
    back = parse(build_trail_gpx(TRAIL, "reverse", DATA, WAYPOINTS))
    assert [w.findtext("g:name", namespaces=NS) for w in back.findall("g:wpt", NS)] == [
        "Vârf",
        None,
        "Cabană",
    ]


def test_linestring_si_linii_degenerate() -> None:
    assert lines_of({"type": "LineString", "coordinates": PART_A}) == [PART_A]
    degenerate = {"type": "MultiLineString", "coordinates": [PART_A, [[25.0, 45.0]], PART_B]}
    assert lines_of(degenerate) == [PART_A, PART_B]
    assert oriented([PART_A, PART_B], "reverse") == [PART_B[::-1], PART_A[::-1]]


def test_numele_fisierului() -> None:
    assert attachment_name("bucegi-omu") == "bucegi-omu.gpx"
    assert attachment_name('a"b/c') == "a-b-c.gpx"


# --- endpoint ---------------------------------------------------------------------------------


@pytest.mark.usefixtures("db")
async def test_descarcare_gpx(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="omu", name="Cabana Omu", geom=GEOMETRY)
    await make_profile(db, trail)
    response = await client.get(f"{URL}/omu/gpx")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("application/gpx+xml")
    assert response.headers["content-disposition"] == 'attachment; filename="omu.gpx"'
    assert response.headers["etag"]
    doc = parse(response.text)
    assert len(segments(doc)) == 2
    assert doc.find("g:metadata/g:copyright", NS).get("author") == "OpenStreetMap contributors"
    assert doc.findall(".//g:trkpt/g:ele", NS)


@pytest.mark.usefixtures("db")
async def test_poi_ca_waypoint_uri(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-poi", geom=GEOMETRY)
    hut = await poi_factory(
        db, category="alpine_hut", name="Cabana Exemplu", ele_m=1650,
        geom={"type": "Point", "coordinates": [25.46, 45.4]},
    )  # fmt: skip
    peak = await poi_factory(
        db, category="peak", name="Vârful", geom={"type": "Point", "coordinates": [25.52, 45.41]}
    )
    gone = await poi_factory(db, category="spring", status="retired")
    other = await poi_factory(db, category="shelter")
    for poi, along in ((peak, 900), (hut, 100), (gone, 50)):
        await db[m.TRAIL_POIS].insert_one(
            {
                "trail_id": trail["_id"],
                "poi_id": poi["_id"],
                "distance_along_m": along,
                "distance_from_trail_m": 10,
            }
        )
    assert other  # a POI of no trail never appears
    doc = parse((await client.get(f"{URL}/cu-poi/gpx")).text)
    assert [w.findtext("g:name", namespaces=NS) for w in doc.findall("g:wpt", NS)] == [
        "Cabana Exemplu",
        "Vârful",
    ]


@pytest.mark.usefixtures("db")
async def test_fara_profil_gpx_ramane_valid(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="fara-profil", geom=GEOMETRY)
    response = await client.get(f"{URL}/fara-profil/gpx")
    assert response.status_code == 200
    assert parse(response.text).findall(".//g:trkpt/g:ele", NS) == []


@pytest.mark.usefixtures("db")
async def test_invers(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="omu", geom=GEOMETRY)
    await make_profile(db, trail)
    doc = parse((await client.get(f"{URL}/omu/gpx", params={"direction": "reverse"})).text)
    assert segments(doc)[0][0].get("lon") == "25.52"


@pytest.mark.usefixtures("db")
async def test_404_si_410(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="ascuns", status="hidden")
    await make_trail(
        db, slug="retras", name="Vechi", status="retired",
        retired_at=datetime(2026, 5, 1, 12, 0, tzinfo=UTC),
    )  # fmt: skip
    assert (await client.get(f"{URL}/ascuns/gpx")).status_code == 404
    assert (await client.get(f"{URL}/nu-exista/gpx")).status_code == 404
    gone = await client.get(f"{URL}/retras/gpx")
    assert gone.status_code == 410
    assert gone.json()["error"]["code"] == "trail_retired"


@pytest.mark.usefixtures("db")
async def test_etag_si_304(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="omu", geom=GEOMETRY)
    etag = (await client.get(f"{URL}/omu/gpx")).headers["etag"]
    same = await client.get(f"{URL}/omu/gpx", headers={"If-None-Match": etag})
    assert same.status_code == 304
    assert same.content == b""
    reverse = await client.get(f"{URL}/omu/gpx", params={"direction": "reverse"})
    assert reverse.headers["etag"] != etag
