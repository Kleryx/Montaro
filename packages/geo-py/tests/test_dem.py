"""DemSampler: bilinear interpolation, nodata, VRT mosaics and speed (issue #70)."""

import time
from pathlib import Path

import numpy as np
import pytest
import rasterio
from montaro_geo.dem import ATTRIBUTION, DemSampler
from rasterio.transform import from_origin

RES = 0.01
NODATA = -32767.0


def write_raster(path: Path, data: np.ndarray, left: float, top: float) -> Path:
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=data.shape[0],
        width=data.shape[1],
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(left, top, RES, RES),
        nodata=NODATA,
    ) as dst:
        dst.write(data.astype("float32"), 1)
    return path


@pytest.fixture
def plane(tmp_path: Path) -> Path:
    """Elevation = 1000 + 100·col + 10·row on a 20×20 grid with origin (25.0E, 46.0N)."""
    rows, cols = np.mgrid[0:20, 0:20]
    return write_raster(tmp_path / "plane.tif", 1000 + 100 * cols + 10 * rows, 25.0, 46.0)


def test_atributia_copernicus() -> None:
    assert ATTRIBUTION.startswith("Copernicus DEM GLO-30: © DLR e.V. 2010-2014")
    assert "provided under COPERNICUS by the European Union and ESA" in ATTRIBUTION


def test_valoarea_exacta_in_centrul_unui_pixel(plane: Path) -> None:
    with DemSampler(plane) as dem:
        # Centrul pixelului (col 3, row 4).
        value = dem.sample(25.0 + 3.5 * RES, 46.0 - 4.5 * RES)
    assert value == pytest.approx(1000 + 300 + 40)


def test_interpolare_biliniara_intre_pixeli(plane: Path) -> None:
    with DemSampler(plane) as dem:
        # La jumătatea distanței dintre centrele pixelilor (3,4) și (4,5): +50 pe col, +5 pe row.
        value = dem.sample(25.0 + 4.0 * RES, 46.0 - 5.0 * RES)
    assert value == pytest.approx(1000 + 350 + 45)


def test_interpolare_pe_raster_neliniar(tmp_path: Path) -> None:
    data = np.array([[0.0, 10.0], [20.0, 40.0]])
    path = write_raster(tmp_path / "small.tif", data, 25.0, 46.0)
    with DemSampler(path) as dem:
        # Centrul mozaicului 2×2: media celor patru valori.
        assert dem.sample(25.0 + RES, 46.0 - RES) == pytest.approx(17.5)
        # Un sfert pe orizontală, jumătate pe verticală.
        assert dem.sample(25.0 + 0.75 * RES, 46.0 - RES) == pytest.approx(13.75)


def test_in_afara_rasterului_este_none(plane: Path) -> None:
    with DemSampler(plane) as dem:
        assert dem.sample(24.9, 45.9) is None
        assert dem.sample(25.1, 46.5) is None
        assert dem.sample(30.0, 40.0) is None


def test_la_marginea_rasterului_se_citeste_valoarea(plane: Path) -> None:
    with DemSampler(plane) as dem:
        assert dem.sample(25.0 + 0.2 * RES, 46.0 - 0.2 * RES) == pytest.approx(1000)
        assert dem.sample(25.0 + 19.9 * RES, 46.0 - 19.9 * RES) == pytest.approx(1000 + 1900 + 190)


def test_nodata_da_none(tmp_path: Path) -> None:
    data = np.full((4, 4), 100.0)
    data[1, 1] = NODATA
    path = write_raster(tmp_path / "hole.tif", data, 25.0, 46.0)
    with DemSampler(path) as dem:
        assert dem.sample(25.0 + 1.5 * RES, 46.0 - 1.5 * RES) is None  # chiar pe gaură
        assert dem.sample(25.0 + 1.9 * RES, 46.0 - 1.9 * RES) is None  # vecin cu gaura
        assert dem.sample(25.0 + 3.5 * RES, 46.0 - 3.5 * RES) == pytest.approx(100)
        out = dem.sample_many(
            [(25.0 + 1.5 * RES, 46.0 - 1.5 * RES), (25.0 + 3.5 * RES, 46.0 - 3.5 * RES)]
        )
    assert np.isnan(out[0])
    assert out[1] == pytest.approx(100)


def test_sample_many_se_potriveste_cu_sample(plane: Path) -> None:
    rng = np.random.default_rng(1)
    coords = np.column_stack([rng.uniform(24.95, 25.25, 300), rng.uniform(45.75, 46.05, 300)])
    with DemSampler(plane) as dem:
        many = dem.sample_many(coords)
        for (lon, lat), value in zip(coords[:60], many[:60], strict=True):
            single = dem.sample(float(lon), float(lat))
            if single is None:
                assert np.isnan(value)
            else:
                assert value == pytest.approx(single)
    assert np.isnan(many).any()
    assert (~np.isnan(many)).any()


def test_sample_many_gol(plane: Path) -> None:
    with DemSampler(plane) as dem:
        assert dem.sample_many([]).shape == (0,)


def test_vrt_din_doua_tile_sintetice_inclusiv_la_granita(tmp_path: Path) -> None:
    from montaro_pipelines.dem.vrt import build_vrt

    west = write_raster(tmp_path / "w.tif", np.full((10, 10), 100.0), 25.0, 46.0)
    east = write_raster(tmp_path / "e.tif", np.full((10, 10), 200.0), 25.1, 46.0)
    vrt = build_vrt([west, east], tmp_path / "mosaic.vrt")
    with DemSampler(vrt) as dem:
        assert dem.sample(25.05, 45.95) == pytest.approx(100)
        assert dem.sample(25.15, 45.95) == pytest.approx(200)
        # La graniță (25.1): jumătate de pixel de fiecare parte, deci media.
        assert dem.sample(25.1, 45.95) == pytest.approx(150)
        assert dem.sample(25.2001, 45.95) is None


def test_zece_mii_de_puncte_sub_doua_secunde(tmp_path: Path) -> None:
    rows, cols = np.mgrid[0:3000, 0:3000]
    path = write_raster(tmp_path / "big.tif", (cols + rows).astype(float), 25.0, 46.0)
    rng = np.random.default_rng(7)
    coords = np.column_stack(
        [rng.uniform(25.0, 25.0 + 3000 * RES, 10_000), rng.uniform(46.0 - 3000 * RES, 46.0, 10_000)]
    )
    with DemSampler(path) as dem:
        start = time.perf_counter()
        values = dem.sample_many(coords)
        elapsed = time.perf_counter() - start
    assert elapsed < 2.0
    assert not np.isnan(values).any()
