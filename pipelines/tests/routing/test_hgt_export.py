"""HGT export of a synthetic DEM (issue #107)."""

import gzip
from pathlib import Path

import numpy as np
import pytest
import rasterio
from montaro_pipelines.routing.hgt import (
    HGT_NODATA,
    HGT_SIZE,
    HgtError,
    cells_of,
    export_hgt,
    tile_name,
)
from rasterio.transform import from_origin

RES = 0.0005  # synthetic DEM resolution in degrees (coarser than the real 1 arc-second)


def elevation(lat: float, lon: float) -> float:
    """A plane: 100 m at (45, 25), +1000 m per degree east and +500 m per degree north."""
    return 100 + 1000 * (lon - 25) + 500 * (lat - 45)


def write_dem(path: Path, west: float, south: float, east: float, north: float) -> Path:
    width, height = round((east - west) / RES), round((north - south) / RES)
    lons = west + (np.arange(width) + 0.5) * RES
    lats = north - (np.arange(height) + 0.5) * RES
    data = (100 + 1000 * (lons[None, :] - 25) + 500 * (lats[:, None] - 45)).astype("float32")
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=height,
        width=width,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(west, north, RES, RES),
        nodata=-32767.0,
        compress="deflate",
    ) as dst:
        dst.write(data, 1)
    return path


def read_hgt(path: Path) -> np.ndarray:
    raw = gzip.decompress(path.read_bytes())
    assert len(raw) == HGT_SIZE * HGT_SIZE * 2
    return np.frombuffer(raw, dtype=">i2").reshape(HGT_SIZE, HGT_SIZE)


def sample(grid: np.ndarray, lat: float, lon: float, cell: tuple[int, int]) -> int:
    """The HGT sample at a coordinate: rows go from the north edge, samples sit on 1/3600 deg."""
    south, west = cell
    row = round((south + 1 - lat) * (HGT_SIZE - 1))
    col = round((lon - west) * (HGT_SIZE - 1))
    return int(grid[row, col])


@pytest.fixture
def exported(tmp_path: Path) -> Path:
    dem = write_dem(tmp_path / "dem.tif", 25.0, 45.0, 27.0, 46.0)
    result = export_hgt(dem, tmp_path / "elevation")
    assert len(result.paths) == 2
    return tmp_path / "elevation"


def test_nume_si_dimensiuni(exported: Path) -> None:
    assert sorted(p.name for p in exported.iterdir()) == ["N45E025.hgt.gz", "N45E026.hgt.gz"]
    for path in exported.iterdir():
        assert read_hgt(path).shape == (3601, 3601)


@pytest.mark.parametrize(
    ("cell", "lat", "lon"),
    [
        ((45, 25), 45.75, 25.25),  # interior point
        ((45, 25), 45.1, 25.9),  # near the north-east
        ((45, 26), 45.5, 26.5),  # in the second tile
    ],
)
def test_valori_in_trei_puncte_de_control(
    exported: Path, cell: tuple[int, int], lat: float, lon: float
) -> None:
    grid = read_hgt(exported / tile_name(*cell))
    assert abs(sample(grid, lat, lon, cell) - elevation(lat, lon)) <= 1


def test_colturile_si_marginile_celulei(exported: Path) -> None:
    grid = read_hgt(exported / "N45E025.hgt.gz")
    assert abs(int(grid[3600, 0]) - elevation(45, 25)) <= 1  # south-west corner
    assert abs(int(grid[0, 3600]) - elevation(46, 26)) <= 1  # north-east corner
    # The shared edge: the east column of one tile is the west column of the next.
    east = read_hgt(exported / "N45E026.hgt.gz")
    assert np.abs(grid[:, 3600].astype(int) - east[:, 0].astype(int)).max() <= 1


def test_valori_big_endian_gzip(exported: Path) -> None:
    raw = gzip.decompress((exported / "N45E025.hgt.gz").read_bytes())
    value = int.from_bytes(raw[:2], "big", signed=True)
    assert abs(value - elevation(46, 25)) <= 1  # first sample = north-west corner


def test_fara_date_devine_nodata(tmp_path: Path) -> None:
    dem = write_dem(tmp_path / "dem.tif", 25.0, 45.0, 26.0, 45.5)  # the northern half is missing
    export_hgt(dem, tmp_path / "out")
    grid = read_hgt(tmp_path / "out" / "N45E025.hgt.gz")
    assert grid[0, 1800] == HGT_NODATA
    assert abs(sample(grid, 45.25, 25.5, (45, 25)) - elevation(45.25, 25.5)) <= 1


def test_celula_complet_goala_e_numarata(tmp_path: Path) -> None:
    dem = write_dem(tmp_path / "dem.tif", 25.0, 45.0, 26.0, 46.0)
    with rasterio.open(dem, "r+") as ds:
        ds.write(np.full((ds.height, ds.width), -32767.0, dtype="float32"), 1)
    result = export_hgt(dem, tmp_path / "out")
    assert result.voids == 1


def test_celulele_unui_dem() -> None:
    assert cells_of((25.0, 45.0, 27.0, 46.0)) == [(45, 25), (45, 26)]
    assert cells_of((24.5, 44.5, 25.5, 45.5)) == [(44, 24), (44, 25), (45, 24), (45, 25)]


@pytest.mark.parametrize(
    ("lat", "lon", "name"),
    [(45, 25, "N45E025.hgt.gz"), (5, 7, "N05E007.hgt.gz"), (-3, -8, "S03W008.hgt.gz")],
)
def test_numele_fisierelor(lat: int, lon: int, name: str) -> None:
    assert tile_name(lat, lon) == name


def test_dem_lipsa(tmp_path: Path) -> None:
    with pytest.raises(HgtError, match="dem download"):
        export_hgt(tmp_path / "nu-exista.vrt", tmp_path / "out")


def test_dem_in_alt_sistem_de_coordonate(tmp_path: Path) -> None:
    path = tmp_path / "utm.tif"
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=4,
        width=4,
        count=1,
        dtype="float32",
        crs="EPSG:3844",
        transform=from_origin(500000, 500000, 30, 30),
    ) as dst:
        dst.write(np.zeros((4, 4), dtype="float32"), 1)
    with pytest.raises(HgtError, match="EPSG:4326"):
        export_hgt(path, tmp_path / "out")


def test_dem_ca_mozaic_vrt(tmp_path: Path) -> None:
    from montaro_pipelines.dem.vrt import build_vrt

    (tmp_path / "tiles").mkdir()
    west = write_dem(tmp_path / "tiles" / "w.tif", 25.0, 45.0, 26.0, 46.0)
    east = write_dem(tmp_path / "tiles" / "e.tif", 26.0, 45.0, 27.0, 46.0)
    vrt = build_vrt([west, east], tmp_path / "copernicus-ro.vrt")
    result = export_hgt(vrt, tmp_path / "out")
    assert [p.name for p in result.paths] == ["N45E025.hgt.gz", "N45E026.hgt.gz"]
    grid = read_hgt(tmp_path / "out" / "N45E026.hgt.gz")
    assert abs(sample(grid, 45.5, 26.5, (45, 26)) - elevation(45.5, 26.5)) <= 1
