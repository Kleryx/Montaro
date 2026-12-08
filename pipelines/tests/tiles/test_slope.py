"""Slope tiles: classification, Horn slope on a known ramp, PMTiles, S3, run (#130)."""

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
from montaro_pipelines.tiles.slope import (
    DemNotFoundError,
    NoSlopeError,
    OutsideCoverageError,
    build_slope,
    classify_slope,
    render_tile,
    slope_degrees,
)
from moto import mock_aws
from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import Compression, TileType
from rasterio.io import MemoryFile  # type: ignore[import-untyped]
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from typer.testing import CliRunner

# A 0.1° × 0.1° square in the Bucegi area, in WGS 84, with a pixel size of 0.001°.
WEST, NORTH, SIZE, PIXELS = 25.0, 45.4, 0.001, 100
NODATA = -32767.0
METERS_PER_DEGREE = 6378137.0 * math.pi / 180  # spherical Web Mercator radius
CENTER_LAT = NORTH - PIXELS * SIZE / 2
YELLOW, ORANGE, RED, MAGENTA, PURPLE = (
    (0xF2, 0xE9, 0x4E),
    (0xF5, 0xA6, 0x23),
    (0xE8, 0x45, 0x2C),
    (0xB3, 0x1B, 0x9E),
    (0x5E, 0x2C, 0xA5),
)


def write_ramp(path: Path, degrees: float, *, hole: bool = False) -> Path:
    """A DEM rising towards the east with a ground slope of exactly `degrees`."""
    rise_per_degree = (
        math.tan(math.radians(degrees)) * METERS_PER_DEGREE * math.cos(math.radians(CENTER_LAT))
    )
    cols = WEST + (np.arange(PIXELS) + 0.5) * SIZE
    data = np.tile(((cols - WEST) * rise_per_degree + 500.0).astype(np.float32), (PIXELS, 1))
    if hole:
        data[40:50, 40:50] = NODATA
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


def tile_at(zoom: int, lon: float, lat: float) -> tuple[int, int]:
    n = 2**zoom
    x = math.floor((lon + 180) / 360 * n)
    y = math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


CENTER = tile_at(15, WEST + PIXELS * SIZE / 2, CENTER_LAT)


def read_png(png: bytes) -> Any:
    with MemoryFile(png) as memory, memory.open() as src:
        assert (src.width, src.height, src.count) == (256, 256, 4)
        return src.read()


def colors(rgba: Any) -> set[tuple[int, ...]]:
    flat = rgba.reshape(4, -1).T
    return {tuple(int(v) for v in px) for px in flat}


@pytest.mark.parametrize(
    ("angle", "color"),
    [
        (0.0, None),
        (24.99, None),
        (25.0, YELLOW),
        (29.99, YELLOW),
        (30.0, ORANGE),
        (34.99, ORANGE),
        (35.0, RED),
        (39.99, RED),
        (40.0, MAGENTA),
        (44.99, MAGENTA),
        (45.0, PURPLE),
        (80.0, PURPLE),
    ],
)
def test_clasele_de_panta(angle: float, color: tuple[int, int, int] | None) -> None:
    pixel = classify_slope(np.array([[angle]]))[:, 0, 0]
    if color is None:
        assert pixel[3] == 0  # transparent
    else:
        assert tuple(int(v) for v in pixel) == (*color, 255)


def test_nan_ramane_transparent() -> None:
    assert classify_slope(np.array([[np.nan]]))[3, 0, 0] == 0


def test_panta_horn_pe_o_rampa_cunoscuta() -> None:
    # 1 m rise per 2 m east-west cell: 26.565°; the same along y gives the same angle.
    x = np.tile(np.arange(5, dtype=np.float64), (5, 1))
    assert slope_degrees(x, 2.0, 2.0) == pytest.approx(np.full((3, 3), 26.565), abs=0.001)
    assert slope_degrees(x.T, 2.0, 2.0) == pytest.approx(np.full((3, 3), 26.565), abs=0.001)
    flat = np.full((5, 5), 1500.0)
    assert slope_degrees(flat, 30.0, 30.0) == pytest.approx(np.zeros((3, 3)))


def test_golul_din_vecinatate_da_nan() -> None:
    grid = np.tile(np.arange(5, dtype=np.float64), (5, 1))
    grid[2, 2] = np.nan
    angle = slope_degrees(grid, 1.0, 1.0)
    assert np.isnan(angle).all()  # every interior cell touches the hole in a 5×5 grid


def test_dem_cu_panta_de_32_de_grade_are_culoarea_clasei_30_35(tmp_path: Path) -> None:
    result = build_slope(write_ramp(tmp_path / "dem.tif", 32.0), tmp_path)
    x, y = CENTER
    with result.path.open("rb") as handle:
        png = Reader(MmapSource(handle)).get(15, x, y)  # type: ignore[no-untyped-call]
    assert png is not None and png[:8] == b"\x89PNG\r\n\x1a\n"
    rgba = read_png(png)
    # Every pixel, including the tile edges (padding reads the neighbours), is 30–35°.
    assert colors(rgba) == {(*ORANGE, 255)}


def test_corectia_mercator_la_45_de_grade_nord(tmp_path: Path) -> None:
    # Without the cos(latitude) correction a 32° ramp would measure about 41° (class 40–45°).
    with rasterio.open(write_ramp(tmp_path / "dem.tif", 32.0)) as dem:
        rgba, missing = render_tile(dem, 15, *CENTER)
    assert colors(rgba) == {(*ORANGE, 255)}
    assert missing == 0


def test_pixelii_sub_25_de_grade_sunt_transparenti(tmp_path: Path) -> None:
    with rasterio.open(write_ramp(tmp_path / "dem.tif", 20.0)) as dem:
        rgba, _ = render_tile(dem, 15, *CENTER)
    assert (rgba[3] == 0).all()
    assert (rgba[:3] == 0).all()
    with pytest.raises(NoSlopeError):  # nothing to show: no empty PMTiles file
        build_slope(write_ramp(tmp_path / "gentle.tif", 20.0), tmp_path / "gentle")
    assert list((tmp_path / "gentle" / "tiles").iterdir()) == []


@pytest.mark.parametrize(
    ("degrees", "color"),
    [(27.0, YELLOW), (37.0, RED), (42.0, MAGENTA), (50.0, PURPLE)],
)
def test_celelalte_clase_pe_rampe(
    tmp_path: Path, degrees: float, color: tuple[int, int, int]
) -> None:
    with rasterio.open(write_ramp(tmp_path / "dem.tif", degrees)) as dem:
        rgba, _ = render_tile(dem, 15, *CENTER)
    assert colors(rgba) == {(*color, 255)}


def test_antetul_pmtiles_si_zoomurile(tmp_path: Path) -> None:
    result = build_slope(write_ramp(tmp_path / "dem.tif", 32.0), tmp_path)
    assert result.path == tmp_path / "tiles" / "slope.pmtiles"
    assert not (tmp_path / "tiles" / "slope.build.pmtiles").exists()
    assert sorted(result.tiles_per_zoom) == list(range(10, 16))
    assert result.tiles == sum(result.tiles_per_zoom.values())
    with result.path.open("rb") as handle:
        reader = Reader(MmapSource(handle))  # type: ignore[no-untyped-call]
        header: dict[str, Any] = reader.header()  # type: ignore[no-untyped-call]
        assert header["tile_type"] == TileType.PNG
        assert header["tile_compression"] == Compression.NONE
        assert (header["min_zoom"], header["max_zoom"]) == (10, 15)
        assert header["addressed_tiles_count"] == result.tiles
        assert header["min_lon_e7"] / 1e7 == pytest.approx(WEST)
        assert header["max_lat_e7"] / 1e7 == pytest.approx(NORTH)
        # a tile outside the DEM is not written
        assert reader.get(10, 0, 0) is None  # type: ignore[no-untyped-call]
        metadata = reader.metadata()  # type: ignore[no-untyped-call]
    assert metadata["format"] == "png"
    assert "Copernicus" in metadata["attribution"]


def test_pixelii_fara_date_raman_transparenti_fara_pante_false(tmp_path: Path) -> None:
    dem_path = write_ramp(tmp_path / "dem.tif", 32.0, hole=True)
    with rasterio.open(dem_path) as dem:
        rgba, missing = render_tile(dem, 15, *CENTER)
    assert missing > 0
    transparent = rgba[3] == 0
    assert transparent.sum() >= missing  # the hole and its 1-pixel ring have no slope
    assert colors(rgba) <= {(*ORANGE, 255), (0, 0, 0, 0)}  # no invented classes at the hole border
    assert build_slope(dem_path, tmp_path / "out").nodata_pixels > 0


def test_lipsa_dem(tmp_path: Path) -> None:
    with pytest.raises(DemNotFoundError):
        build_slope(tmp_path / "lipsa.vrt", tmp_path)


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
        build_slope(path, tmp_path)
    assert list((tmp_path / "tiles").iterdir()) == []


def test_fisierul_ajunge_in_data_tiles_si_in_s3(tmp_path: Path) -> None:
    dem = write_ramp(tmp_path / "dem.tif", 32.0)
    with mock_aws():
        s3: Any = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="montaro-tiles")
        result = build_slope(
            dem, tmp_path, s3_client=s3, bucket="montaro-tiles", today=date(2026, 12, 7)
        )
        assert result.s3_key == "slope/ro-2026-12-07.pmtiles"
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
    import montaro_pipelines.tiles.cmd_slope as cmd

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
    write_ramp(tmp_path / "dem" / "copernicus-ro.vrt", 32.0, hole=True)  # GDAL sniffs the content
    result = CliRunner().invoke(app, ["tiles", "slope"])
    assert result.exit_code == 0, result.output
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["kind"] == "tiles"
    assert run["status"] == "succeeded"
    assert run["stats"]["layer"] == "slope"
    assert run["stats"]["nodata_pixels"] > 0
    assert set(run["stats"]["tiles_per_zoom"]) == {str(z) for z in range(10, 16)}
    assert (tmp_path / "tiles" / "slope.pmtiles").exists()


def test_fara_dem_iese_cu_cod_2_si_marcheaza_rularea_esuata(
    tmp_path: Path, cli_env: FakeDb
) -> None:
    result = CliRunner().invoke(app, ["tiles", "slope"])
    assert result.exit_code == 2
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["status"] == "failed"
    assert "dem download" in run["error"]
