"""The `trails` tile source: offsets on shared paths, filtering, zoom rules and PMTiles output."""

import gzip
import io
import time
from pathlib import Path
from typing import Any

import mapbox_vector_tile
import pytest
from montaro_pipelines.tiles.trails import (
    EXTENT,
    NoTilesError,
    TrailTiles,
    lonlat_to_tile,
    write_pmtiles,
)
from pmtiles.reader import MemorySource, Reader
from pymongo.database import Database

from .conftest import BRANCH_WAY_ID, EXPECTED_ORDER, SHARED_WAY_ID

Document = dict[str, Any]

# The shared path starts at 25.45, 45.40.
LON, LAT = 25.46, 45.405

LINE_KEYS = {
    "trail_id", "slug", "name", "activity", "marking_shape", "marking_color",
    "offset_index", "offset_count", "sac_scale", "role",
}  # fmt: skip
WAY_KEYS = {"way_id", "highway", "sac_scale", "trail_visibility", "surface", "routes_count"}


def decode(tiles: TrailTiles, z: int) -> dict[str, Any]:
    x, y = lonlat_to_tile(LON, LAT, z)
    data = tiles.tile(z, x, y)
    return mapbox_vector_tile.decode(data, default_options={"y_coord_down": True}) if data else {}


def test_trei_trasee_pe_aceeasi_poteca(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tile = decode(TrailTiles.load(mongo), 14)
    lines = tile["trail_lines"]["features"]
    shared = [f["properties"] for f in lines if f["properties"]["offset_count"] == 3]
    assert len(shared) == 3
    by_offset = sorted(shared, key=lambda p: p["offset_index"])
    assert [p["slug"] for p in by_offset] == EXPECTED_ORDER
    assert [p["offset_index"] for p in by_offset] == [0, 1, 2]
    assert {p["trail_id"] for p in by_offset} == {
        str(trails_db[slug]["_id"]) for slug in EXPECTED_ORDER
    }


def test_traseul_retras_nu_apare(mongo: Database[Document], trails_db: dict[str, Document]) -> None:
    tile = decode(TrailTiles.load(mongo), 14)
    slugs = {f["properties"]["slug"] for f in tile["trail_lines"]["features"]}
    assert "retras" not in slugs
    assert str(trails_db["retras"]["_id"]) not in {
        f["properties"]["trail_id"] for f in tile["trail_lines"]["features"]
    }


def test_traseul_ascuns_nu_apare(mongo: Database[Document], trails_db: dict[str, Document]) -> None:
    mongo.trails.update_one({"slug": "dot-red"}, {"$set": {"status": "hidden"}})
    tile = decode(TrailTiles.load(mongo), 14)
    shared = [f["properties"] for f in tile["trail_lines"]["features"]]
    assert "dot-red" not in {p["slug"] for p in shared}
    assert {p["offset_count"] for p in shared if p["slug"] != "stripe-red"} == {2}


def test_zoom_6_e_gol_si_zoom_12_are_potecile(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tiles = TrailTiles.load(mongo)
    assert decode(tiles, 6) == {}
    assert set(decode(tiles, 7)) == {"trail_lines"}
    assert set(decode(tiles, 11)) == {"trail_lines"}
    assert set(decode(tiles, 12)) == {"trail_lines", "trail_ways"}


def test_proprietatile_respecta_contractul(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tile = decode(TrailTiles.load(mongo), 12)
    lines = [f["properties"] for f in tile["trail_lines"]["features"]]
    for props in lines:
        assert set(props) <= LINE_KEYS
        assert LINE_KEYS - set(props) <= {"sac_scale", "name"}
        assert props["role"] in ("main", "alternative")
        assert props["activity"] == "hiking"
    red = {p["role"]: p for p in lines if p["slug"] == "stripe-red"}
    assert red["main"]["marking_shape"] == "stripe"
    assert red["main"]["marking_color"] == "red"
    assert red["main"]["sac_scale"] == "T3"
    # Ramura proprie traseului e „alternative” și e singură pe potecă.
    assert red["alternative"]["offset_count"] == 1
    # sac_scale necunoscut lipsește, nu e inventat.
    blue = next(p for p in lines if p["slug"] == "stripe-blue")
    assert "sac_scale" not in blue

    ways = {f["properties"]["way_id"]: f["properties"] for f in tile["trail_ways"]["features"]}
    assert set(ways) == {SHARED_WAY_ID, BRANCH_WAY_ID}
    for props in ways.values():
        assert set(props) <= WAY_KEYS
    assert ways[SHARED_WAY_ID] == {
        "way_id": SHARED_WAY_ID,
        "highway": "path",
        "sac_scale": "mountain_hiking",
        "trail_visibility": "good",
        "routes_count": 3,
    }
    assert ways[BRANCH_WAY_ID]["routes_count"] == 1


def test_geometria_e_in_coordonate_de_tile(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tile = decode(TrailTiles.load(mongo), 12)
    for feature in tile["trail_lines"]["features"]:
        geometry = feature["geometry"]
        assert geometry["type"] in ("LineString", "MultiLineString")
        coords = geometry["coordinates"]
        flat = coords if geometry["type"] == "LineString" else [p for part in coords for p in part]
        assert all(-64 <= x <= EXTENT + 64 and -64 <= y <= EXTENT + 64 for x, y in flat)


def test_tile_departe_de_trasee_e_gol(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tiles = TrailTiles.load(mongo)
    x, y = lonlat_to_tile(28.0, 44.2, 12)
    assert tiles.tile(12, x, y) == b""


def test_tile_la_zoom_12_sub_200_ms(
    mongo: Database[Document], trails_db: dict[str, Document]
) -> None:
    tiles = TrailTiles.load(mongo)
    x, y = lonlat_to_tile(LON, LAT, 12)
    started = time.perf_counter()
    data = tiles.tile(12, x, y)
    elapsed = time.perf_counter() - started
    assert data
    assert elapsed < 0.2


def test_scrie_pmtiles(mongo: Database[Document], trails_db: dict[str, Document]) -> None:
    buffer = io.BytesIO()
    count = write_pmtiles(TrailTiles.load(mongo), buffer)
    assert count > 0
    reader = Reader(MemorySource(buffer.getvalue()))
    header = reader.header()
    assert header["min_zoom"] == 7
    assert header["max_zoom"] == 16
    x, y = lonlat_to_tile(LON, LAT, 14)
    data = reader.get(14, x, y)
    assert data
    tile = mapbox_vector_tile.decode(gzip.decompress(data))
    assert {f["properties"]["offset_count"] for f in tile["trail_lines"]["features"]} >= {3}
    assert reader.get(6, *lonlat_to_tile(LON, LAT, 6)) is None
    assert reader.metadata()["attribution"] == "© OpenStreetMap contributors"


def test_fara_trasee_nu_scrie_o_arhiva_goala(mongo: Database[Document]) -> None:
    tiles = TrailTiles.load(mongo)
    assert tiles.tile(14, *lonlat_to_tile(LON, LAT, 14)) == b""
    with pytest.raises(NoTilesError):
        write_pmtiles(tiles, io.BytesIO())


def test_scrie_fisierul_atomic(
    mongo: Database[Document], trails_db: dict[str, Document], tmp_path: Path
) -> None:
    target = tmp_path / "trails.pmtiles"
    assert write_pmtiles(TrailTiles.load(mongo), target) > 0
    assert Reader(MemorySource(target.read_bytes())).header()["max_zoom"] == 16
    assert [p.name for p in tmp_path.iterdir()] == ["trails.pmtiles"]


def test_fara_trasee_nu_lasa_fisier(mongo: Database[Document], tmp_path: Path) -> None:
    target = tmp_path / "trails.pmtiles"
    with pytest.raises(NoTilesError):
        write_pmtiles(TrailTiles.load(mongo), target)
    assert list(tmp_path.iterdir()) == []
