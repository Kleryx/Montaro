"""Build the GraphHopper routing graph for Romania from the downloaded PBF and the DEM.

Steps, in order: export the DEM as HGT tiles, copy the newest PBF, stop the service and delete the
old graph, run the GraphHopper import in Docker, restart the service and wait for `GET /health`.
The data comes only from the downloaded PBF and DEM (no Overpass, no automatic relief download).
"""

import os
import shutil
import subprocess
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import httpx

from montaro_pipelines.common.log import get_logger
from montaro_pipelines.routing.hgt import HgtError, export_hgt
from montaro_pipelines.tiles.basemap import PbfNotFoundError, latest_pbf

DEFAULT_GH_URL = "http://localhost:8989"
HEALTH_TIMEOUT_S = 30 * 60
HEALTH_INTERVAL_S = 10.0
SERVICE = "graphhopper"
COMPOSE = ("docker", "compose", "--profile", "geo")
ATTRIBUTION = "© OpenStreetMap contributors"

log = get_logger("montaro.routing.build")

Runner = Callable[[Sequence[str]], int]
HealthCheck = Callable[[], bool]


class RoutingBuildError(Exception):
    exit_code = 1


class DemMissingError(RoutingBuildError):
    exit_code = 2


class ImportFailedError(RoutingBuildError):
    exit_code = 3


class PbfMissingError(RoutingBuildError):
    exit_code = 4


class HealthTimeoutError(RoutingBuildError):
    exit_code = 5


@dataclass(frozen=True)
class BuildResult:
    pbf: str
    hgt_tiles: int
    hgt_void_tiles: int
    seconds: float


def gh_url() -> str:
    return os.environ.get("MONTARO_GH_URL") or DEFAULT_GH_URL


def run_command(command: Sequence[str]) -> int:
    return subprocess.run(command, check=False).returncode  # noqa: S603


def http_health_check(base_url: str) -> HealthCheck:
    def check() -> bool:
        try:
            return httpx.get(f"{base_url.rstrip('/')}/health", timeout=5.0).status_code == 200
        except httpx.HTTPError:
            return False

    return check


def wait_until_healthy(
    check: HealthCheck,
    *,
    timeout_s: float = HEALTH_TIMEOUT_S,
    interval_s: float = HEALTH_INTERVAL_S,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> None:
    """Poll `check` until it is true; `HealthTimeoutError` after `timeout_s` seconds."""
    deadline = clock() + timeout_s
    while True:
        if check():
            return
        if clock() >= deadline:
            raise HealthTimeoutError(
                f"GraphHopper nu răspunde la GET /health în {timeout_s / 60:g} de minute"
            )
        sleep(interval_s)


def copy_pbf(pbf: Path, target: Path) -> None:
    """Copy through a temporary file so `target` is never half written."""
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".part")
    shutil.copyfile(pbf, partial)
    partial.replace(target)


def delete_graph_cache(cache: Path) -> None:
    try:
        shutil.rmtree(cache, ignore_errors=False)
    except FileNotFoundError:
        return
    except OSError as exc:
        raise RoutingBuildError(f"nu pot șterge {cache}: {exc}") from exc


def build_routing(
    data_dir: Path,
    *,
    pbf: Path | None = None,
    runner: Runner | None = None,
    health: HealthCheck | None = None,
    health_timeout_s: float = HEALTH_TIMEOUT_S,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> BuildResult:
    started = clock()
    runner = runner or run_command
    gh_dir = data_dir / "graphhopper"
    dem = data_dir / "dem" / "copernicus-ro.vrt"
    try:
        source = pbf or latest_pbf(data_dir / "osm")
    except PbfNotFoundError as exc:
        raise PbfMissingError(str(exc)) from exc
    if not dem.exists():
        raise DemMissingError(f"{dem} nu există: rulează `montaro-pipelines dem download`")

    log.info("hgt_export_start", dem=str(dem))
    try:
        hgt = export_hgt(dem, gh_dir / "elevation")
    except HgtError as exc:
        raise DemMissingError(str(exc)) from exc
    log.info("hgt_export_done", tiles=len(hgt.paths), void_tiles=hgt.voids)

    copy_pbf(source, gh_dir / "romania.osm.pbf")

    # The running service holds the old graph open: stop it before deleting the graph.
    if runner([*COMPOSE, "stop", SERVICE]) != 0:
        raise ImportFailedError("`docker compose stop graphhopper` a eșuat")
    delete_graph_cache(gh_dir / "graph-cache")
    log.info("graphhopper_import_start", pbf=source.name)
    code = runner([*COMPOSE, "run", "--rm", SERVICE, "import"])
    if code != 0:
        raise ImportFailedError(f"importul GraphHopper a ieșit cu codul {code}")

    if runner([*COMPOSE, "up", "-d", SERVICE]) != 0:
        raise ImportFailedError("`docker compose up -d graphhopper` a eșuat")
    wait_until_healthy(
        health or http_health_check(gh_url()),
        timeout_s=health_timeout_s,
        sleep=sleep,
        clock=clock,
    )
    return BuildResult(
        pbf=source.name,
        hgt_tiles=len(hgt.paths),
        hgt_void_tiles=hgt.voids,
        seconds=round(clock() - started, 1),
    )
