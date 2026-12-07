"""Terrain tiles: Terrarium codec, tile counts, PMTiles header, publishing and the run (#105)."""

import math
from datetime import date
from pathlib import Path
from typing import Any

import boto3
import numpy as np
import pytest
import rasterio  # type: ignore[import-untyped]
from montaro_pipelines.cli import app
from montaro_pipelines.common import runs
from montaro_pipelines.tiles import terrain
from montaro_pipelines.tiles.terrain import (
    DemNotFoundError,
    OutsideCoverageError,
    build_terrain,
    decode_terrarium,
    encode_terrarium,
    png_bytes,
)
from moto import mock_aws
from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from rasterio.io import MemoryFile  # type: ignore[import-untyped]
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from typer.testing import CliRunner

# A 0.2° × 0.2° square in the Bucegi area, in WGS 84, with a pixel size of 0.002°.
WEST, NORTH, SIZE, PIXELS = 25.0, 45.4, 0.002, 100
NODATA = -32767.0


def elevation_at(lon: float) -> float:
    """Test terrain: rises 1000 m per 0.1° of longitude, starting at 500 m."""
    return 500.0 + (lon - WEST) * 10000.0


def write_dem(path: Path, *, hole: bool = True) -> Path:
    cols = WEST + (np.arange(PIXELS) + 0.5) * SIZE
    data = np.tile(np.array([elevation_at(c) for c in cols], dtype=np.float32), (PIXELS, 1))
    if hole:
        data[:10, :10] = NODATA
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        width=PIXELS,
        height=PIXELS,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(WEST, NORTH, SIZE, SIZE),
        nodata=NODATA,
    ) as out:
        out.write(data, 1)
    return path


def lonlat_of_tile(zoom: int, x: int, y: int) -> tuple[float, float, float, float]:
    """West, south, east, north of an XYZ tile (slippy-map formulas)."""
    n = 2**zoom

    def lat(row: int) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / n))))

    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def expected_tiles(zoom: int) -> int:
    """Brute force: tiles whose area overlaps the DEM (with a positive area)."""
    west, south, east, north = WEST, NORTH - PIXELS * SIZE, WEST + PIXELS * SIZE, NORTH
    n = 2**zoom
    return sum(
        1
        for x in range(n)
        for y in range(n)
        if (b := lonlat_of_tile(zoom, x, y))
        and b[0] < east
        and b[2] > west
        and b[1] < north
        and b[3] > south
    )


@pytest.mark.parametrize(
    "meters",
    [-500.0, -0.04, 0.0, 0.1, 1.5, 123.456, 1234.5678, 2505.0, 2544.9, 8848.86, 20000.0],
)
def test_codarea_terrarium_se_decodeaza_in_aceeasi_altitudine(meters: float) -> None:
    rgb = encode_terrarium(np.array([[meters]], dtype=np.float32))
    assert decode_terrarium(rgb)[0, 0] == pytest.approx(meters, abs=0.1)


def test_codarea_urmeaza_formula_terrarium() -> None:
    # 1000.5 m → 33768.5 → R = 131, G = 232, B = 128
    rgb = encode_terrarium(np.array([[1000.5]]))
    assert rgb[:, 0, 0].tolist() == [131, 232, 128]
    r, g, b = (int(v) for v in rgb[:, 0, 0])
    assert (r * 256 + g + b / 256) - 32768 == 1000.5


def test_valori_in_afara_domeniului_sunt_limitate() -> None:
    decoded = decode_terrarium(encode_terrarium(np.array([[-99999.0, 99999.0]])))
    assert decoded[0, 0] == -32768.0
    assert decoded[0, 1] == pytest.approx(32767.996, abs=0.01)


def test_png_ul_pastreaza_pixelii() -> None:
    rgb = encode_terrarium(np.linspace(0, 3000, 256 * 256).reshape(256, 256))
    with MemoryFile(png_bytes(rgb)) as memory, memory.open() as src:
        assert (src.width, src.height, src.count) == (256, 256, 3)
        assert np.array_equal(src.read(), rgb)


def test_antet_pmtiles_si_numarul_de_tile_uri_pe_zoom(tmp_path: Path) -> None:
    dem = write_dem(tmp_path / "dem.tif")
    result = build_terrain(dem, tmp_path)
    assert result.path == tmp_path / "tiles" / "terrain.pmtiles"
    assert not (tmp_path / "tiles" / "terrain.build.pmtiles").exists()
    assert sorted(result.tiles_per_zoom) == list(range(5, 13))
    for zoom, count in result.tiles_per_zoom.items():
        assert count == expected_tiles(zoom), zoom
    assert result.tiles == sum(result.tiles_per_zoom.values())

    with result.path.open("rb") as handle:
        reader = Reader(MmapSource(handle))  # type: ignore[no-untyped-call]
        header: dict[str, Any] = reader.header()  # type: ignore[no-untyped-call]
        assert header["tile_type"] == TileType.PNG
        assert header["tile_compression"] == Compression.NONE
        assert (header["min_zoom"], header["max_zoom"]) == (5, 12)
        assert header["addressed_tiles_count"] == result.tiles
        assert header["min_lon_e7"] / 1e7 == pytest.approx(WEST)
        assert header["max_lat_e7"] / 1e7 == pytest.approx(NORTH)
        # a tile outside the DEM is not written
        assert reader.get(5, 0, 0) is None  # type: ignore[no-untyped-call]
        tile_x, tile_y = _tile_at(12, 25.1, 45.3)
        png = reader.get(12, tile_x, tile_y)  # type: ignore[no-untyped-call]
    assert png is not None and png[:8] == b"\x89PNG\r\n\x1a\n"
    with MemoryFile(png) as memory, memory.open() as src:
        elevation = decode_terrarium(src.read())
    west, south, east, north = lonlat_of_tile(12, tile_x, tile_y)
    # Longitude → pixel column: Web Mercator x is linear in longitude.
    for col in (64, 128, 192):
        lon = west + (col + 0.5) / 256 * (east - west)
        assert elevation[100, col] == pytest.approx(elevation_at(lon), abs=2.0)
    assert (south, north) != (0, 0)


def _tile_at(zoom: int, lon: float, lat: float) -> tuple[int, int]:
    n = 2**zoom
    x = math.floor((lon + 180) / 360 * n)
    y = math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


def test_pixelii_fara_date_au_altitudine_0_si_sunt_numarati(tmp_path: Path) -> None:
    holey = build_terrain(write_dem(tmp_path / "a.tif"), tmp_path / "a")
    full = build_terrain(write_dem(tmp_path / "b.tif", hole=False), tmp_path / "b")
    assert holey.nodata_pixels > full.nodata_pixels > 0  # tile corners outside the DEM count too
    # The hole is the 10×10 pixels in the north-west corner of the DEM; the top zoom level has
    # no outside-of-DEM pixel inside the tile, so look at a high zoom around the hole.
    x, y = _tile_at(12, WEST + 0.002, NORTH - 0.002)
    with (tmp_path / "a" / "tiles" / "terrain.pmtiles").open("rb") as handle:
        reader = Reader(MmapSource(handle))  # type: ignore[no-untyped-call]
        png = reader.get(12, x, y)  # type: ignore[no-untyped-call]
    assert png is not None
    with MemoryFile(png) as memory, memory.open() as src:
        elevation = decode_terrarium(src.read())
    assert (elevation == 0.0).sum() > 0
    assert elevation.min() == 0.0  # no negative or garbage values


def test_lipsa_dem(tmp_path: Path) -> None:
    with pytest.raises(DemNotFoundError):
        build_terrain(tmp_path / "lipsa.vrt", tmp_path)


def test_dem_in_afara_romaniei(tmp_path: Path) -> None:
    path = tmp_path / "paris.tif"
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        width=4,
        height=4,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(2.0, 49.0, 0.01, 0.01),
    ) as out:
        out.write(np.zeros((4, 4), dtype=np.float32), 1)
    with pytest.raises(OutsideCoverageError):
        build_terrain(path, tmp_path)
    assert list((tmp_path / "tiles").iterdir()) == []


def test_ordinea_tile_urilor_e_cea_din_pmtiles() -> None:
    tiles = list(terrain.iter_tiles((WEST, NORTH - 0.2, WEST + 0.2, NORTH)))
    ids = [zxy_to_tileid(*t) for t in tiles]
    assert ids == sorted(ids)
    assert len(ids) == len(set(ids))


def test_fisierul_ajunge_in_data_tiles_si_in_s3(tmp_path: Path) -> None:
    dem = write_dem(tmp_path / "dem.tif")
    with mock_aws():
        s3: Any = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="montaro-tiles")
        result = build_terrain(
            dem, tmp_path, s3_client=s3, bucket="montaro-tiles", today=date(2026, 12, 7)
        )
        assert result.s3_key == "terrain/ro-2026-12-07.pmtiles"
        body = s3.get_object(Bucket="montaro-tiles", Key=result.s3_key)["Body"].read()
    assert body == result.path.read_bytes()


class FakeCollection:
    def __init__(self) -> None:
        self.docs: list[dict[str, Any]] = []

    def insert_one(self, doc: dict[str, Any]) -> None:
        self.docs.append(doc)

    def update_one(self, flt: dict[str, Any], update: dict[str, Any]) -> Any:
        for doc in self.docs:
            if doc["_id"] == flt["_id"] and doc["status"] == flt["status"]:
                doc.update(update["$set"])
                return type("R", (), {"matched_count": 1})()
        return type("R", (), {"matched_count": 0})()


class FakeDb(dict[str, FakeCollection]):
    def __missing__(self, name: str) -> FakeCollection:
        self[name] = FakeCollection()
        return self[name]


@pytest.fixture
def cli_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> FakeDb:
    import montaro_pipelines.tiles.cmd_terrain as cmd

    db = FakeDb()

    class FakeClient:
        def close(self) -> None:
            pass

    monkeypatch.setattr(cmd, "connect", lambda: FakeClient())
    monkeypatch.setattr(cmd, "database_of", lambda _c: db)
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.delenv("S3_ENDPOINT", raising=False)
    return db


def test_rularea_apare_in_import_runs(tmp_path: Path, cli_env: FakeDb) -> None:
    (tmp_path / "dem").mkdir()
    write_dem(tmp_path / "dem" / "copernicus-ro.vrt")  # GDAL sniffs the content, not the name
    result = CliRunner().invoke(app, ["tiles", "terrain"])
    assert result.exit_code == 0, result.output
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["kind"] == "tiles"
    assert run["status"] == "succeeded"
    assert run["stats"]["layer"] == "terrain"
    assert run["stats"]["nodata_pixels"] > 0
    assert set(run["stats"]["tiles_per_zoom"]) == {str(z) for z in range(5, 13)}
    assert (tmp_path / "tiles" / "terrain.pmtiles").exists()


def test_fara_dem_iese_cu_cod_2_si_marcheaza_rularea_esuata(
    tmp_path: Path, cli_env: FakeDb
) -> None:
    result = CliRunner().invoke(app, ["tiles", "terrain"])
    assert result.exit_code == 2
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["status"] == "failed"
    assert "dem download" in run["error"]
