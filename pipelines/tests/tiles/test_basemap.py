"""Basemap: Planetiler arguments, PMTiles header check, publishing and the run record (#71)."""

import gzip
import os
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import boto3
import pytest
from montaro_pipelines.cli import app
from montaro_pipelines.common import runs
from montaro_pipelines.tiles import basemap
from montaro_pipelines.tiles.basemap import (
    BOUNDS,
    PLANETILER_IMAGE,
    InvalidHeaderError,
    PbfNotFoundError,
    PlanetilerError,
    build_basemap,
    latest_pbf,
    planetiler_command,
    validate_header,
)
from moto import mock_aws
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from typer.testing import CliRunner


def write_pmtiles(
    path: Path,
    *,
    tile_type: TileType = TileType.MVT,
    min_zoom: int = 0,
    max_zoom: int = 14,
    bounds: tuple[float, float, float, float] = BOUNDS,
) -> Path:
    with path.open("wb") as handle:
        writer = Writer(handle)
        # The writer derives the zoom range from the tiles it receives.
        for zoom in sorted({min_zoom, max_zoom}):
            writer.write_tile(zxy_to_tileid(zoom, 0, 0), gzip.compress(b"tile", mtime=0))
        west, south, east, north = bounds
        writer.finalize(
            {
                "tile_type": tile_type,
                "tile_compression": Compression.GZIP,
                "min_zoom": min_zoom,
                "max_zoom": max_zoom,
                "min_lon_e7": int(west * 1e7),
                "min_lat_e7": int(south * 1e7),
                "max_lon_e7": int(east * 1e7),
                "max_lat_e7": int(north * 1e7),
                "center_zoom": 0,
                "center_lon_e7": 0,
                "center_lat_e7": 0,
            },
            {"name": "basemap"},
        )
    return path


class FakePlanetiler:
    """Stands in for `subprocess.run`: records the command and writes the build output."""

    def __init__(self, code: int = 0, **header: Any) -> None:
        self.code = code
        self.header = header
        self.commands: list[list[str]] = []

    def __call__(self, command: Sequence[str]) -> int:
        self.commands.append(list(command))
        output = next(a for a in command if a.startswith("--output="))
        host = Path(self.data_dir) / output.removeprefix("--output=/data/")
        if self.code == 0:
            write_pmtiles(host, **self.header)
        return self.code

    data_dir: Path


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    (tmp_path / "osm").mkdir()
    (tmp_path / "osm" / "romania-251201.osm.pbf").write_bytes(b"PBF")
    return tmp_path


def fake(data_dir: Path, code: int = 0, **header: Any) -> FakePlanetiler:
    runner = FakePlanetiler(code, **header)
    runner.data_dir = data_dir
    return runner


def test_argumentele_planetiler(data_dir: Path) -> None:
    pbf = data_dir / "osm" / "romania-251201.osm.pbf"
    command = planetiler_command(pbf, data_dir)
    assert command[:3] == ["docker", "run", "--rm"]
    assert PLANETILER_IMAGE in command
    assert PLANETILER_IMAGE.rsplit(":", 1)[1] != "latest"
    assert "JAVA_TOOL_OPTIONS=-Xmx4g" in command
    assert f"{data_dir.resolve()}:/data" in command
    assert "--osm-path=/data/osm/romania-251201.osm.pbf" in command
    assert "--output=/data/tiles/basemap.build.pmtiles" in command
    assert "--download" in command
    assert "--bounds=19.5,43.3,30.5,48.6" in command
    assert "--maxzoom=14" in command
    assert "--languages=ro,en,hu,de" in command


def test_pbf_din_afara_data_se_monteaza_separat(data_dir: Path, tmp_path_factory: Any) -> None:
    outside = tmp_path_factory.mktemp("elsewhere") / "ro.osm.pbf"
    outside.write_bytes(b"PBF")
    command = planetiler_command(outside, data_dir)
    assert "--osm-path=/input/ro.osm.pbf" in command
    assert f"{outside.resolve()}:/input/ro.osm.pbf:ro" in command


def test_cel_mai_recent_pbf(tmp_path: Path) -> None:
    old = tmp_path / "romania-250101.osm.pbf"
    new = tmp_path / "romania-251201.osm.pbf"
    old.write_bytes(b"1")
    new.write_bytes(b"2")
    os.utime(old, (time.time() - 1000, time.time() - 1000))
    assert latest_pbf(tmp_path) == new


def test_fara_pbf(tmp_path: Path) -> None:
    with pytest.raises(PbfNotFoundError):
        latest_pbf(tmp_path)


def test_antet_valid(tmp_path: Path) -> None:
    header = validate_header(write_pmtiles(tmp_path / "ok.pmtiles"))
    assert header["max_zoom"] == 14


@pytest.mark.parametrize(
    "kwargs",
    [
        {"tile_type": TileType.PNG},
        {"max_zoom": 12},
        {"min_zoom": 3},
        {"bounds": (0.0, 0.0, 10.0, 10.0)},
    ],
    ids=["tip", "maxzoom", "minzoom", "limite"],
)
def test_antet_gresit(tmp_path: Path, kwargs: dict[str, Any]) -> None:
    with pytest.raises(InvalidHeaderError):
        validate_header(write_pmtiles(tmp_path / "bad.pmtiles", **kwargs))


def test_fisier_care_nu_e_pmtiles(tmp_path: Path) -> None:
    junk = tmp_path / "junk.pmtiles"
    junk.write_bytes(b"nu sunt tile-uri")
    with pytest.raises(InvalidHeaderError):
        validate_header(junk)


def test_fisier_valid_ajunge_in_data_tiles_si_in_s3(data_dir: Path) -> None:
    from datetime import date

    with mock_aws():
        s3: Any = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="montaro-tiles")
        runner = fake(data_dir)
        result = build_basemap(
            data_dir / "osm" / "romania-251201.osm.pbf",
            data_dir,
            s3_client=s3,
            bucket="montaro-tiles",
            runner=runner,
            today=date(2026, 12, 7),
        )
        assert result.path == data_dir / "tiles" / "basemap.pmtiles"
        assert result.path.exists()
        assert not (data_dir / "tiles" / "basemap.build.pmtiles").exists()
        assert result.s3_key == "basemap/ro-2026-12-07.pmtiles"
        body = s3.get_object(Bucket="montaro-tiles", Key=result.s3_key)["Body"].read()
        assert body == result.path.read_bytes()
    assert len(runner.commands) == 1


def test_antet_gresit_nu_publica_nimic_si_nu_urca_in_s3(data_dir: Path) -> None:
    with mock_aws():
        s3: Any = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="montaro-tiles")
        with pytest.raises(InvalidHeaderError):
            build_basemap(
                data_dir / "osm" / "romania-251201.osm.pbf",
                data_dir,
                s3_client=s3,
                bucket="montaro-tiles",
                runner=fake(data_dir, max_zoom=10),
            )
        assert "Contents" not in s3.list_objects_v2(Bucket="montaro-tiles")
    assert list((data_dir / "tiles").iterdir()) == []


def test_planetiler_care_esueaza(data_dir: Path) -> None:
    with pytest.raises(PlanetilerError, match="137"):
        build_basemap(
            data_dir / "osm" / "romania-251201.osm.pbf", data_dir, runner=fake(data_dir, code=137)
        )


def test_un_basemap_existent_nu_e_stricat_de_o_rulare_esuata(data_dir: Path) -> None:
    (data_dir / "tiles").mkdir()
    existing = write_pmtiles(data_dir / "tiles" / "basemap.pmtiles")
    before = existing.read_bytes()
    with pytest.raises(InvalidHeaderError):
        build_basemap(
            data_dir / "osm" / "romania-251201.osm.pbf",
            data_dir,
            runner=fake(data_dir, max_zoom=9),
        )
    assert existing.read_bytes() == before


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
def cli_env(data_dir: Path, monkeypatch: pytest.MonkeyPatch) -> FakeDb:
    import montaro_pipelines.tiles.cmd_basemap as cmd

    db = FakeDb()

    class FakeClient:
        def close(self) -> None:
            pass

    monkeypatch.setattr(cmd, "connect", lambda: FakeClient())
    monkeypatch.setattr(cmd, "database_of", lambda _c: db)
    monkeypatch.setenv("DATA_DIR", str(data_dir))
    monkeypatch.delenv("S3_ENDPOINT", raising=False)
    return db


def test_rularea_apare_in_import_runs(
    cli_env: FakeDb, data_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(basemap, "run_command", fake(data_dir))
    result = CliRunner().invoke(app, ["tiles", "basemap"])
    assert result.exit_code == 0, result.output
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["kind"] == "tiles"
    assert run["status"] == "succeeded"
    assert run["stats"]["pbf"] == "romania-251201.osm.pbf"
    assert run["stats"]["layer"] == "basemap"
    assert "© OpenMapTiles © OpenStreetMap contributors" == run["stats"]["attribution"]


def test_antet_gresit_iese_cu_cod_2_si_marcheaza_rularea_esuata(
    cli_env: FakeDb, data_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(basemap, "run_command", fake(data_dir, max_zoom=8))
    result = CliRunner().invoke(app, ["tiles", "basemap"])
    assert result.exit_code == 2
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["status"] == "failed"
    assert "zoom" in run["error"]


def test_fara_pbf_iese_cu_cod_4(
    cli_env: FakeDb, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    empty = tmp_path / "gol"
    empty.mkdir()
    monkeypatch.setenv("DATA_DIR", str(empty))
    result = CliRunner().invoke(app, ["tiles", "basemap"])
    assert result.exit_code == 4
    assert cli_env[runs.m.IMPORT_RUNS].docs == []
