"""The `contours` tile source as Martin serves it: index lines at zoom 11-12, all from zoom 13."""

import gzip
from pathlib import Path

import mapbox_vector_tile
import pytest
from montaro_pipelines.tiles.contours import ContourLine, ContourTiles, write_pmtiles
from montaro_pipelines.tiles.trails import lonlat_to_tile
from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import Compression, TileType
from shapely.geometry import LineString

LON, LAT = 25.46, 45.405
# Test data: lines every 20 m from 1480 to 1620 m, side by side in one area.
ELEVATIONS = list(range(1480, 1621, 20))


@pytest.fixture(scope="module")
def archive(tmp_path_factory: pytest.TempPathFactory) -> Path:
    lines = [
        ContourLine(ele, LineString([(LON, LAT + i * 0.0002), (LON + 0.002, LAT + i * 0.0002)]))
        for i, ele in enumerate(ELEVATIONS)
    ]
    path = tmp_path_factory.mktemp("contours") / "contours.pmtiles"
    write_pmtiles(ContourTiles(lines), path)
    return path


def features(archive: Path, z: int) -> list[dict[str, object]]:
    x, y = lonlat_to_tile(LON, LAT, z)
    with archive.open("rb") as handle:
        raw = Reader(MmapSource(handle)).get(z, x, y)
    if not raw:
        return []
    layer = mapbox_vector_tile.decode(gzip.decompress(raw))["contours"]
    return [f["properties"] for f in layer["features"]]


def test_zoom_12_doar_liniile_index(archive: Path) -> None:
    found = features(archive, 12)
    assert sorted(f["ele_m"] for f in found) == [1500, 1600]  # type: ignore[type-var]
    assert all(f["index"] is True for f in found)


def test_zoom_11_doar_liniile_index(archive: Path) -> None:
    assert sorted(f["ele_m"] for f in features(archive, 11)) == [1500, 1600]  # type: ignore[type-var]


def test_zoom_13_toate_liniile(archive: Path) -> None:
    found = features(archive, 13)
    assert sorted(f["ele_m"] for f in found) == ELEVATIONS  # type: ignore[type-var]
    assert {f["ele_m"]: f["index"] for f in found}[1520] is False


def test_sub_zoom_11_nu_exista_tile_uri(archive: Path) -> None:
    assert features(archive, 10) == []


def test_antetul_arhivei(archive: Path) -> None:
    with archive.open("rb") as handle:
        reader = Reader(MmapSource(handle))
        header = reader.header()
        metadata = reader.metadata()
    assert header["tile_type"] == TileType.MVT
    assert header["tile_compression"] == Compression.GZIP
    assert (header["min_zoom"], header["max_zoom"]) == (11, 16)
    assert metadata["vector_layers"][0]["id"] == "contours"
