"""Loading the OSM import into MongoDB (issue #147)."""

import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from montaro_api.core.db import CODEC_OPTIONS
from montaro_pipelines.common.db import connect
from montaro_pipelines.osm.cmd_import import run_import
from montaro_pipelines.osm.load import (
    clean_line,
    geometry_hash,
    link_trail_pois,
    make_slug,
    slugify,
)
from montaro_pipelines.osm.pois import Poi
from montaro_pipelines.osm.steps.step_20_assemble import activity_of
from pymongo.database import Database

FIXTURE = Path(__file__).parents[1] / "fixtures/osm/load/trails.osm"
Db = Database[dict[str, Any]]


@pytest.fixture
def db(test_db_name: str) -> Iterator[Db]:
    from montaro_api.core.config import get_settings

    client = connect(get_settings().mongodb_url_test)
    try:
        yield client.get_database(test_db_name, codec_options=CODEC_OPTIONS)
    finally:
        client.close()


# --- fără bază de date -------------------------------------------------------------------


def test_slug_fara_diacritice_limitat_la_60_de_caractere() -> None:
    assert slugify("Valea Mălăiești – Șaua Țigăneștilor") == "valea-malaiesti-saua-tiganestilor"
    assert make_slug("Vârful Omu", None, None, 42) == "varful-omu-42"
    assert make_slug(None, "Cabana Ștefan", "Vârful Înalt", 7) == "cabana-stefan-varful-inalt-7"
    assert make_slug(None, None, None, 7) == "traseu-7"
    assert make_slug("???", None, None, 7) == "traseu-7"
    long = make_slug("a" * 30 + " " + "b" * 40, None, None, 9)
    assert long == "a" * 30 + "-" + "b" * 29 + "-9"


def test_hash_ul_geometriei_ignora_zecimalele_de_dupa_a_sasea() -> None:
    a = [[[25.0000001, 45.0], [25.1, 45.1]]]
    b = [[[25.0000004, 45.0], [25.1, 45.1]]]
    c = [[[25.00001, 45.0], [25.1, 45.1]]]
    assert geometry_hash(a) == geometry_hash(b)
    assert geometry_hash(a) != geometry_hash(c)
    assert len(geometry_hash(a)) == 64


def test_linia_curatata_nu_are_puncte_consecutive_identice() -> None:
    assert clean_line([(25.0, 45.0), (25.0, 45.0), (25.1, 45.0)]) == [[25.0, 45.0], [25.1, 45.0]]


@pytest.mark.parametrize(
    ("tags", "activity"),
    [
        ({"route": "hiking"}, "hiking"),
        ({"route": "foot"}, "hiking"),
        ({"route": "mtb"}, "mtb"),
        ({"route": "bicycle"}, "bicycle"),
        ({"route": "running"}, "running"),
        ({"route": "ski", "piste:type": "skitour"}, "ski_touring"),
        ({"route": "piste", "piste:type": "skitour"}, "ski_touring"),
        ({"route": "piste", "piste:type": "hike"}, "snowshoe"),
        ({"route": "ski", "piste:type": "downhill"}, None),
        ({"route": "ski"}, None),
    ],
)
def test_maparea_activitatii(tags: dict[str, str], activity: str | None) -> None:
    assert activity_of(tags) == activity


def _poi(osm_id: int, category: str, lon: float, lat: float) -> Poi:
    return Poi("n", osm_id, category, None, None, {}, lon, lat)


def test_legaturi_traseu_poi_la_cel_mult_100_m_si_parcari_langa_capete() -> None:
    trail = uuid.uuid4()
    parts = [[[25.0, 45.0], [25.03, 45.0]], [[25.03, 45.0], [25.06, 45.0]]]
    pois = [
        (uuid.uuid4(), _poi(50, "peak", 25.01, 45.0005)),  # ~56 m, la ~787 m de start
        (uuid.uuid4(), _poi(51, "spring", 25.02, 45.002)),  # ~222 m: nu
        (uuid.uuid4(), _poi(52, "parking", 25.001, 44.9996)),  # lângă start: da
        (uuid.uuid4(), _poi(53, "parking", 25.03, 45.0003)),  # la ~2,4 km de capete: nu
        (uuid.uuid4(), _poi(54, "viewpoint", 25.045, 44.9995)),  # pe a doua porțiune
    ]
    links = link_trail_pois([(trail, parts)], pois)
    by_poi = {link["poi_id"]: link for link in links}
    assert set(by_poi) == {pois[0][0], pois[2][0], pois[4][0]}
    peak = by_poi[pois[0][0]]
    assert 50 <= peak["distance_from_trail_m"] <= 60
    assert 760 <= peak["distance_along_m"] <= 810
    parking = by_poi[pois[2][0]]
    assert parking["distance_along_m"] < 100
    view = by_poi[pois[4][0]]
    # cumulat: lungimea primei porțiuni (~2,36 km) + ~1,18 km pe a doua
    assert 3450 <= view["distance_along_m"] <= 3620
    assert [link["poi_id"] for link in links] == [pois[2][0], pois[0][0], pois[4][0]]


# --- cu MongoDB (doar în CI) ---------------------------------------------------------------


def test_importul_fixture_ului_incarca_traseele_potecile_si_poi(db: Db) -> None:
    result = run_import(db, FIXTURE)
    assert result.status == "succeeded", result.error

    trails = {t["osm_id"]: t for t in db.trails.find()}
    assert set(trails) == {10, 12}
    hiking = trails[10]
    assert hiking["slug"] == "valea-malaiesti-saua-tiganestilor-10"
    assert hiking["activity"] == "hiking"
    assert hiking["status"] == "active"
    assert hiking["ref"] == "01MN02"
    assert hiking["marking"] == {"shape": "stripe", "color": "red", "raw": "red:white:red_bar"}
    assert hiking["geom"]["type"] == "MultiLineString"
    assert hiking["start_point"]["coordinates"] == [25.0, 45.0]
    assert hiking["end_point"]["coordinates"] == [25.06, 45.0]
    assert hiking["is_loop"] is False
    assert (hiking["gap_count"], hiking["gap_length_m"]) == (0, 0)
    assert 4600 <= hiking["length_m"] <= 4800
    assert len(hiking["geometry_hash"]) == 64
    assert hiking["last_import_run_id"] == result.run_id
    assert hiking["tags"]["osmc:symbol"] == "red:white:red_bar"
    assert hiking["name_normalized"] == "valea malaiesti saua tiganestilor"

    ski = trails[12]
    assert ski["activity"] == "ski_touring"
    assert ski["slug"] == "cabana-stefan-varful-inalt-12"
    assert (ski["from_name"], ski["to_name"]) == ("Cabana Ștefan", "Vârful Înalt")

    ways = {w["_id"]: w for w in db.trail_ways.find()}
    assert set(ways) == {100, 101, 102}
    assert ways[100]["highway"] == "path"
    assert ways[100]["sac_scale"] == "mountain_hiking"
    assert ways[100]["geom"]["coordinates"][0] == [25.0, 45.0]

    members = list(db.trail_way_members.find({"trail_id": hiking["_id"]}).sort("sequence", 1))
    assert [(x["sequence"], x["way_id"], x["reversed"]) for x in members] == [
        (0, 100, False),
        (1, 101, False),
    ]

    pois = {p["osm_id"]: p for p in db.pois.find()}
    assert set(pois) == {50, 51, 52, 53}
    assert pois[50]["category"] == "peak"
    assert pois[50]["ele_m"] == 1820
    assert pois[50]["geom"] == {"type": "Point", "coordinates": [25.01, 45.0005]}

    links = {link["poi_id"]: link for link in db.trail_pois.find({"trail_id": hiking["_id"]})}
    assert set(links) == {pois[50]["_id"], pois[52]["_id"]}

    run = db.import_runs.find_one({"_id": result.run_id})
    assert run is not None
    assert run["kind"] == "osm"
    assert run["status"] == "succeeded"
    assert run["stats"]["trails_inserted"] == 2
    codes = {(i["code"], i["osm_id"]) for i in db.import_issues.find({"run_id": result.run_id})}
    assert ("unsupported_route_type", 13) in codes
    assert ("empty_geometry", 14) in codes


def test_al_doilea_import_nu_dubleaza_si_nu_schimba_slugurile(db: Db) -> None:
    first = run_import(db, FIXTURE)
    assert first.status == "succeeded", first.error
    before = {t["osm_id"]: (t["_id"], t["slug"]) for t in db.trails.find()}
    poi_ids = {p["osm_id"]: p["_id"] for p in db.pois.find()}
    db.trails.update_one({"osm_id": 10}, {"$set": {"slug": "slug-ales-de-editor"}})

    second = run_import(db, FIXTURE)
    assert second.status == "succeeded", second.error

    after = {t["osm_id"]: (t["_id"], t["slug"]) for t in db.trails.find()}
    assert after[10] == (before[10][0], "slug-ales-de-editor")
    assert after[12] == before[12]
    assert {p["osm_id"]: p["_id"] for p in db.pois.find()} == poi_ids
    assert db.trails.count_documents({}) == 2
    assert db.trail_ways.count_documents({}) == 3
    assert db.trail_way_members.count_documents({}) == 3
    assert db.pois.count_documents({}) == 4
    assert db.trail_pois.count_documents({}) == 2
    assert second.stats["trails_inserted"] == 0
    assert second.stats["trails_updated"] == 2
    assert second.stats["trails_changed_geometry"] == 0
    trail = db.trails.find_one({"osm_id": 10})
    assert trail is not None
    assert trail["last_import_run_id"] == second.run_id
