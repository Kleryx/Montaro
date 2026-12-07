"""`routing build`: step order, health wait, failures and the import run (issue #107)."""

import os
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from montaro_pipelines.cli import app
from montaro_pipelines.common import runs
from montaro_pipelines.routing import build
from montaro_pipelines.routing.build import (
    DemMissingError,
    HealthTimeoutError,
    ImportFailedError,
    PbfMissingError,
    build_routing,
    http_health_check,
    run_command,
    wait_until_healthy,
)
from typer.testing import CliRunner

from .test_hgt_export import write_dem


class Steps:
    """Fake `subprocess.run` that records the order of commands and what exists at each one."""

    def __init__(self, data_dir: Path, codes: dict[str, int] | None = None) -> None:
        self.data_dir = data_dir
        self.codes = codes or {}
        self.log: list[str] = []
        self.cache_existed_at_import: bool | None = None

    def __call__(self, command: Sequence[str]) -> int:
        action = "import" if "run" in command else command[4]
        self.log.append(action)
        cache = self.data_dir / "graphhopper" / "graph-cache"
        if action == "import":
            self.cache_existed_at_import = cache.exists()
            assert (self.data_dir / "graphhopper" / "romania.osm.pbf").read_bytes() == b"PBF-NEW"
            assert (self.data_dir / "graphhopper" / "elevation" / "N45E025.hgt.gz").exists()
            cache.mkdir(parents=True, exist_ok=True)
            (cache / "nodes").write_bytes(b"new")
        return self.codes.get(action, 0)


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    (tmp_path / "dem").mkdir()
    write_dem(tmp_path / "dem" / "copernicus-ro.vrt", 25.0, 45.0, 26.0, 45.2)  # a GeoTIFF is fine
    (tmp_path / "osm").mkdir()
    old = tmp_path / "osm" / "romania-251101.osm.pbf"
    old.write_bytes(b"PBF-OLD")
    new = tmp_path / "osm" / "romania-251201.osm.pbf"
    new.write_bytes(b"PBF-NEW")
    old_mtime = new.stat().st_mtime - 100
    os.utime(old, (old_mtime, old_mtime))
    stale = tmp_path / "graphhopper" / "graph-cache"
    stale.mkdir(parents=True)
    (stale / "nodes").write_bytes(b"old")
    return tmp_path


def healthy() -> bool:
    return True


def test_pasii_in_ordine_si_graful_vechi_sters_inainte_de_import(data_dir: Path) -> None:
    steps = Steps(data_dir)
    result = build_routing(data_dir, runner=steps, health=healthy)
    assert steps.log == ["stop", "import", "up"]
    assert steps.cache_existed_at_import is False
    assert (data_dir / "graphhopper" / "graph-cache" / "nodes").read_bytes() == b"new"
    assert result.pbf == "romania-251201.osm.pbf"
    assert result.hgt_tiles == 1


def test_comenzile_docker_compose(data_dir: Path) -> None:
    commands: list[list[str]] = []

    def runner(command: Sequence[str]) -> int:
        commands.append(list(command))
        return 0

    build_routing(data_dir, runner=runner, health=healthy)
    assert commands == [
        ["docker", "compose", "--profile", "geo", "stop", "graphhopper"],
        ["docker", "compose", "--profile", "geo", "run", "--rm", "graphhopper", "import"],
        ["docker", "compose", "--profile", "geo", "up", "-d", "graphhopper"],
    ]


def test_pbf_ales_explicit(data_dir: Path) -> None:
    other = data_dir / "osm" / "altul.osm.pbf"
    other.write_bytes(b"PBF-NEW")
    result = build_routing(data_dir, pbf=other, runner=Steps(data_dir), health=healthy)
    assert result.pbf == "altul.osm.pbf"


def test_importul_esuat_nu_porneste_serviciul(data_dir: Path) -> None:
    steps = Steps(data_dir, {"import": 1})
    with pytest.raises(ImportFailedError, match="codul 1"):
        build_routing(data_dir, runner=steps, health=healthy)
    assert steps.log == ["stop", "import"]


def test_fara_dem_nu_ruleaza_nimic(data_dir: Path) -> None:
    (data_dir / "dem" / "copernicus-ro.vrt").unlink()
    steps = Steps(data_dir)
    with pytest.raises(DemMissingError, match="dem download"):
        build_routing(data_dir, runner=steps, health=healthy)
    assert steps.log == []


def test_fara_pbf(data_dir: Path) -> None:
    for pbf in (data_dir / "osm").iterdir():
        pbf.unlink()
    with pytest.raises(PbfMissingError, match="osm download"):
        build_routing(data_dir, runner=Steps(data_dir), health=healthy)


# --- GET /health -------------------------------------------------------------------------------


class FakeTime:
    def __init__(self) -> None:
        self.now = 0.0
        self.sleeps: list[float] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def test_asteapta_pana_raspunde() -> None:
    t = FakeTime()
    answers = iter([False, False, True])
    wait_until_healthy(lambda: next(answers), sleep=t.sleep, clock=t.clock, interval_s=10)
    assert t.sleeps == [10, 10]


def test_health_care_nu_raspunde_in_30_de_minute_esueaza_clar() -> None:
    t = FakeTime()
    with pytest.raises(HealthTimeoutError, match="30 de minute"):
        wait_until_healthy(lambda: False, sleep=t.sleep, clock=t.clock)
    assert 1800 <= t.now < 1800 + 10


def test_build_cu_health_care_nu_raspunde(data_dir: Path) -> None:
    t = FakeTime()
    with pytest.raises(HealthTimeoutError):
        build_routing(
            data_dir, runner=Steps(data_dir), health=lambda: False, sleep=t.sleep, clock=t.clock
        )


@respx.mock
def test_health_http_simulat() -> None:
    route = respx.get("http://gh.test:8989/health").mock(
        side_effect=[
            httpx.ConnectError("refuzat"),
            httpx.Response(503),
            httpx.Response(200, text="OK"),
        ]
    )
    check = http_health_check("http://gh.test:8989/")
    assert [check(), check(), check()] == [False, False, True]
    assert route.call_count == 3


def test_run_command_cu_subprocess_real() -> None:
    assert run_command([sys.executable, "-c", "raise SystemExit(0)"]) == 0
    assert run_command([sys.executable, "-c", "raise SystemExit(7)"]) == 7
    assert subprocess.run([sys.executable, "-c", "pass"], check=False).returncode == 0


def test_copiaza_pbf_fara_fisier_partial(tmp_path: Path) -> None:
    src = tmp_path / "a.osm.pbf"
    src.write_bytes(b"x")
    build.copy_pbf(src, tmp_path / "out" / "romania.osm.pbf")
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["romania.osm.pbf"]


# --- the command and `import_runs` ---------------------------------------------------------------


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
    import montaro_pipelines.routing.cmd_build as cmd

    db = FakeDb()

    class FakeClient:
        def close(self) -> None:
            pass

    monkeypatch.setattr(cmd, "connect", lambda: FakeClient())
    monkeypatch.setattr(cmd, "database_of", lambda _c: db)
    monkeypatch.setenv("DATA_DIR", str(data_dir))
    return db


def test_rularea_apare_in_import_runs(
    cli_env: FakeDb, data_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(build, "run_command", Steps(data_dir))
    monkeypatch.setattr(build, "http_health_check", lambda _url: healthy)
    result = CliRunner().invoke(app, ["routing", "build"])
    assert result.exit_code == 0, result.output
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["kind"] == "routing"
    assert run["status"] == "succeeded"
    assert run["stats"]["pbf"] == "romania-251201.osm.pbf"
    assert run["stats"]["hgt_tiles"] == 1
    assert run["stats"]["attribution"] == "© OpenStreetMap contributors"


def test_import_esuat_apare_ca_esuat(
    cli_env: FakeDb, data_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(build, "run_command", Steps(data_dir, {"import": 2}))
    result = CliRunner().invoke(app, ["routing", "build"])
    assert result.exit_code == 3
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["status"] == "failed"
    assert "codul 2" in run["error"]


def test_fara_dem_iese_cu_cod_2(cli_env: FakeDb, data_dir: Path) -> None:
    (data_dir / "dem" / "copernicus-ro.vrt").unlink()
    result = CliRunner().invoke(app, ["routing", "build"])
    assert result.exit_code == 2
    [run] = cli_env[runs.m.IMPORT_RUNS].docs
    assert run["status"] == "failed"
