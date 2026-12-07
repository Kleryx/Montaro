"""Copernicus DEM tile URLs, download with 404 handling, S3 upload and the CLI (issue #70)."""

from pathlib import Path
from typing import Any

import boto3
import httpx
import pytest
import respx
from montaro_pipelines.cli import app
from montaro_pipelines.common import runs
from montaro_pipelines.dem.download import DemDownloadError, download_tiles
from montaro_pipelines.dem.tiles import (
    InvalidBboxError,
    Tile,
    parse_bbox,
    tiles_for_bbox,
)
from moto import mock_aws
from typer.testing import CliRunner

BASE = "https://copernicus-dem-30m.s3.amazonaws.com"


def test_url_pentru_trei_tile_uri_cunoscute() -> None:
    assert Tile(45, 25).url == (
        f"{BASE}/Copernicus_DSM_COG_10_N45_00_E025_00_DEM/Copernicus_DSM_COG_10_N45_00_E025_00_DEM.tif"
    )
    assert Tile(43, 20).url == (
        f"{BASE}/Copernicus_DSM_COG_10_N43_00_E020_00_DEM/Copernicus_DSM_COG_10_N43_00_E020_00_DEM.tif"
    )
    assert Tile(48, 29).url == (
        f"{BASE}/Copernicus_DSM_COG_10_N48_00_E029_00_DEM/Copernicus_DSM_COG_10_N48_00_E029_00_DEM.tif"
    )


def test_emisfera_sud_si_vest() -> None:
    assert Tile(-5, -7).stem == "Copernicus_DSM_COG_10_S05_00_W007_00_DEM"
    assert Tile(5, 7).stem == "Copernicus_DSM_COG_10_N05_00_E007_00_DEM"


def test_tile_urile_bbox_ului_romaniei() -> None:
    tiles = tiles_for_bbox(*parse_bbox("20.0,43.5,30.0,48.5"))
    assert len(tiles) == 10 * 6
    assert Tile(43, 20) in tiles and Tile(48, 29) in tiles
    assert Tile(49, 25) not in tiles and Tile(43, 30) not in tiles


def test_marginea_pe_grad_intreg_nu_adauga_tile() -> None:
    assert tiles_for_bbox(25.0, 45.0, 26.0, 46.0) == [Tile(45, 25)]
    assert tiles_for_bbox(25.5, 45.5, 26.5, 46.5) == [
        Tile(45, 25),
        Tile(45, 26),
        Tile(46, 25),
        Tile(46, 26),
    ]


@pytest.mark.parametrize("text", ["1,2,3", "a,b,c,d", "30,43,20,48", "20,43,30,95"])
def test_bbox_invalid(text: str) -> None:
    with pytest.raises(InvalidBboxError):
        parse_bbox(text)


@respx.mock
def test_un_404_nu_opreste_descarcarea_si_apare_in_log(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    sea, land = Tile(46, 29), Tile(45, 25)
    respx.get(sea.url).mock(return_value=httpx.Response(404))
    respx.get(land.url).mock(return_value=httpx.Response(200, content=b"TIF-DATA"))
    with httpx.Client() as http:
        summary = download_tiles([sea, land], tmp_path, http=http, sleep=lambda _s: None)
    assert summary.missing == [sea]
    assert [p.name for p in summary.downloaded] == [land.filename]
    assert (tmp_path / land.filename).read_bytes() == b"TIF-DATA"
    assert not (tmp_path / sea.filename).exists()
    captured = capsys.readouterr()
    assert "dem.tile_missing" in captured.out + captured.err


@respx.mock
def test_tile_ul_existent_nu_se_descarca_din_nou(tmp_path: Path) -> None:
    tile = Tile(45, 25)
    (tmp_path / tile.filename).write_bytes(b"deja")
    route = respx.get(tile.url).mock(return_value=httpx.Response(200, content=b"nou"))
    with httpx.Client() as http:
        summary = download_tiles([tile], tmp_path, http=http, sleep=lambda _s: None)
    assert not route.called
    assert summary.reused == [tmp_path / tile.filename]


@respx.mock
def test_reincearca_la_5xx(tmp_path: Path) -> None:
    tile = Tile(45, 25)
    route = respx.get(tile.url).mock(
        side_effect=[httpx.Response(503), httpx.Response(200, content=b"ok")]
    )
    sleeps: list[float] = []
    with httpx.Client() as http:
        summary = download_tiles([tile], tmp_path, http=http, sleep=sleeps.append)
    assert route.call_count == 2
    assert sleeps == [5]
    assert len(summary.downloaded) == 1


@respx.mock
def test_eroare_4xx_alta_decat_404_opreste(tmp_path: Path) -> None:
    tile = Tile(45, 25)
    respx.get(tile.url).mock(return_value=httpx.Response(403))
    with httpx.Client() as http, pytest.raises(DemDownloadError, match="403"):
        download_tiles([tile], tmp_path, http=http, sleep=lambda _s: None)
    assert list(tmp_path.glob("*")) == []


@respx.mock
def test_retea_cazuta_dupa_toate_reincercarile(tmp_path: Path) -> None:
    tile = Tile(45, 25)
    respx.get(tile.url).mock(side_effect=httpx.ConnectError("jos"))
    with httpx.Client() as http, pytest.raises(DemDownloadError):
        download_tiles([tile], tmp_path, http=http, sleep=lambda _s: None)
    assert list(tmp_path.glob("*")) == []


@mock_aws
@respx.mock
def test_tile_urile_noi_ajung_in_s3(tmp_path: Path) -> None:
    s3: Any = boto3.client("s3", region_name="us-east-1")
    s3.create_bucket(Bucket="montaro-data")
    tile = Tile(45, 25)
    respx.get(tile.url).mock(return_value=httpx.Response(200, content=b"TIF"))
    with httpx.Client() as http:
        download_tiles([tile], tmp_path, http=http, s3_client=s3, bucket="montaro-data")
    body = s3.get_object(Bucket="montaro-data", Key=f"dem/{tile.filename}")["Body"].read()
    assert body == b"TIF"


class FakeDb(dict):  # type: ignore[type-arg]
    """Doar atât cât folosește `runs`: `db[collection].insert_one/update_one`."""

    def __missing__(self, name: str) -> "FakeCollection":
        self[name] = FakeCollection()
        return self[name]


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


@respx.mock
def test_comanda_inregistreaza_rularea_cu_kind_dem(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import montaro_pipelines.dem.cmd_download as cmd

    db = FakeDb()

    class FakeClient:
        def close(self) -> None:
            pass

    monkeypatch.setattr(cmd, "connect", lambda: FakeClient())
    monkeypatch.setattr(cmd, "database_of", lambda _c: db)
    monkeypatch.delenv("S3_ENDPOINT", raising=False)
    import numpy as np
    import rasterio
    from rasterio.transform import from_origin

    land, sea = Tile(45, 25), Tile(45, 26)
    from io import BytesIO

    buffer = BytesIO()
    with rasterio.MemoryFile() as memory:
        with memory.open(
            driver="GTiff",
            height=4,
            width=4,
            count=1,
            dtype="float32",
            crs="EPSG:4326",
            transform=from_origin(25.0, 46.0, 0.25, 0.25),
            nodata=-32767.0,
        ) as dst:
            dst.write(np.full((4, 4), 5, dtype="float32"), 1)
        buffer.write(memory.read())
    respx.get(land.url).mock(return_value=httpx.Response(200, content=buffer.getvalue()))
    respx.get(sea.url).mock(return_value=httpx.Response(404))

    result = CliRunner().invoke(
        app, ["dem", "download", "--bbox", "25.0,45.0,27.0,46.0", "--dest", str(tmp_path)]
    )
    assert result.exit_code == 0, result.output
    assert (tmp_path / "copernicus-ro.vrt").exists()
    [run] = db[runs.m.IMPORT_RUNS].docs
    assert run["kind"] == "dem"
    assert run["status"] == "succeeded"
    assert run["stats"] == {
        "tiles_requested": 2,
        "tiles_downloaded": 1,
        "tiles_reused": 0,
        "tiles_missing": 1,
    }


def test_bbox_gresit_iese_cu_cod_2() -> None:
    result = CliRunner().invoke(app, ["dem", "download", "--bbox", "1,2,3"])
    assert result.exit_code == 2
