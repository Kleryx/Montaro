"""VRT written as XML from synthetic tiles (issue #70)."""

import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest
import rasterio
from montaro_pipelines.dem.vrt import VrtError, build_vrt
from rasterio.transform import from_origin


def tile(path: Path, value: float, left: float, top: float, res: float = 0.01) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=10,
        width=10,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(left, top, res, res),
        nodata=-32767.0,
    ) as dst:
        dst.write(np.full((10, 10), value, dtype="float32"), 1)
    return path


def test_dimensiuni_geotransform_si_surse(tmp_path: Path) -> None:
    a = tile(tmp_path / "tiles" / "a.tif", 1, 25.0, 46.0)
    b = tile(tmp_path / "tiles" / "b.tif", 2, 25.1, 46.0)
    out = build_vrt([a, b], tmp_path / "m.vrt")
    root = ET.parse(out).getroot()  # noqa: S314
    assert root.tag == "VRTDataset"
    assert (root.get("rasterXSize"), root.get("rasterYSize")) == ("20", "10")
    assert root.findtext("GeoTransform", "").split(",")[0] == "25.0"
    sources = root.findall(".//SimpleSource")
    assert [s.findtext("SourceFilename") for s in sources] == ["tiles/a.tif", "tiles/b.tif"]
    assert all(s.find("SourceFilename").get("relativeToVRT") == "1" for s in sources)  # type: ignore[union-attr]
    offsets = [(s.find("DstRect").get("xOff"), s.find("DstRect").get("yOff")) for s in sources]  # type: ignore[union-attr]
    assert offsets == [("0", "0"), ("10", "0")]


def test_mozaic_cu_decalaj_pe_verticala(tmp_path: Path) -> None:
    a = tile(tmp_path / "a.tif", 1, 25.0, 46.0)
    b = tile(tmp_path / "b.tif", 2, 25.0, 45.9)
    out = build_vrt([a, b], tmp_path / "m.vrt")
    root = ET.parse(out).getroot()  # noqa: S314
    assert (root.get("rasterXSize"), root.get("rasterYSize")) == ("10", "20")
    with rasterio.open(out) as ds:
        assert ds.read(1)[0, 0] == 1
        assert ds.read(1)[19, 9] == 2


def test_fara_tile_uri(tmp_path: Path) -> None:
    with pytest.raises(VrtError):
        build_vrt([], tmp_path / "m.vrt")


def test_rezolutii_diferite_sunt_respinse(tmp_path: Path) -> None:
    a = tile(tmp_path / "a.tif", 1, 25.0, 46.0)
    b = tile(tmp_path / "b.tif", 2, 25.1, 46.0, res=0.02)
    with pytest.raises(VrtError):
        build_vrt([a, b], tmp_path / "m.vrt")


def test_nodata_pastrat(tmp_path: Path) -> None:
    a = tile(tmp_path / "a.tif", 1, 25.0, 46.0)
    out = build_vrt([a], tmp_path / "m.vrt")
    root = ET.parse(out).getroot()  # noqa: S314
    assert root.findtext(".//NoDataValue") == "-32767.0"
