"""Vector basemap for Romania: Planetiler with the OpenMapTiles profile, written as PMTiles.

Martin serves `data/tiles/basemap.pmtiles` as the `basemap` source. The data comes only from the
downloaded PBF extract (no Overpass, no hosted tile servers).
"""

import os
import subprocess
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import TileType

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.log import get_logger

PLANETILER_IMAGE = "ghcr.io/onthegomap/planetiler:0.8.4"
BOUNDS = (19.5, 43.3, 30.5, 48.6)  # min_lon, min_lat, max_lon, max_lat
MIN_ZOOM = 0
MAX_ZOOM = 14
LANGUAGES = "ro,en,hu,de"
JAVA_MEMORY = "4g"
ATTRIBUTION = "© OpenMapTiles © OpenStreetMap contributors"
S3_PREFIX = "basemap/"
DEFAULT_TILES_BUCKET = "montaro-tiles"
BOUNDS_TOLERANCE_DEG = 0.01

OUTPUT_NAME = "basemap.pmtiles"
BUILD_NAME = "basemap.build.pmtiles"

log = get_logger("montaro.tiles.basemap")

Runner = Callable[[Sequence[str]], int]


class BasemapError(Exception):
    exit_code = 1


class InvalidHeaderError(BasemapError):
    exit_code = 2


class PlanetilerError(BasemapError):
    exit_code = 3


class PbfNotFoundError(BasemapError):
    exit_code = 4


@dataclass(frozen=True)
class BasemapResult:
    path: Path
    size_bytes: int
    tiles: int
    s3_key: str | None


def tiles_bucket() -> str:
    return os.environ.get("S3_BUCKET_TILES", DEFAULT_TILES_BUCKET)


def latest_pbf(osm_dir: Path) -> Path:
    """The most recently modified `*.osm.pbf` in `osm_dir`."""
    candidates = sorted(osm_dir.glob("*.osm.pbf"), key=lambda p: (p.stat().st_mtime, p.name))
    if not candidates:
        raise PbfNotFoundError(f"niciun extras PBF în {osm_dir}: rulează `osm download`")
    return candidates[-1]


def planetiler_command(pbf: Path, data_dir: Path) -> list[str]:
    """`docker run` arguments: `data_dir` is mounted at /data, a PBF outside it read-only."""
    data = data_dir.resolve()
    source = pbf.resolve()
    mounts = ["-v", f"{data}:/data"]
    try:
        osm_path = f"/data/{source.relative_to(data).as_posix()}"
    except ValueError:
        osm_path = f"/input/{source.name}"
        mounts += ["-v", f"{source}:{osm_path}:ro"]
    west, south, east, north = BOUNDS
    return [
        "docker",
        "run",
        "--rm",
        "-e",
        f"JAVA_TOOL_OPTIONS=-Xmx{JAVA_MEMORY}",
        *mounts,
        PLANETILER_IMAGE,
        f"--osm-path={osm_path}",
        f"--output=/data/tiles/{BUILD_NAME}",
        "--force",
        "--download",
        f"--bounds={west},{south},{east},{north}",
        f"--maxzoom={MAX_ZOOM}",
        f"--languages={LANGUAGES}",
    ]


def read_header(path: Path) -> dict[str, Any]:
    with path.open("rb") as handle:
        reader = Reader(MmapSource(handle))  # type: ignore[no-untyped-call]
        header: dict[str, Any] = reader.header()  # type: ignore[no-untyped-call]
    return header


def validate_header(path: Path) -> dict[str, Any]:
    """MVT tiles, zoom 0–14 and the expected bounds; otherwise `InvalidHeaderError`."""
    try:
        header = read_header(path)
    except Exception as exc:  # unreadable or not a PMTiles archive
        raise InvalidHeaderError(f"{path.name} nu e o arhivă PMTiles validă: {exc}") from exc
    problems: list[str] = []
    if header["tile_type"] != TileType.MVT:
        problems.append(f"tip de tile {header['tile_type']}, nu mvt")
    if header["min_zoom"] != MIN_ZOOM or header["max_zoom"] != MAX_ZOOM:
        problems.append(f"zoom {header['min_zoom']}–{header['max_zoom']}, nu {MIN_ZOOM}–{MAX_ZOOM}")
    found = (
        header["min_lon_e7"] / 1e7,
        header["min_lat_e7"] / 1e7,
        header["max_lon_e7"] / 1e7,
        header["max_lat_e7"] / 1e7,
    )
    if any(abs(a - b) > BOUNDS_TOLERANCE_DEG for a, b in zip(found, BOUNDS, strict=True)):
        problems.append(f"limite {found}, nu {BOUNDS}")
    if problems:
        raise InvalidHeaderError("; ".join(problems))
    return header


def run_command(command: Sequence[str]) -> int:
    return subprocess.run(command, check=False).returncode  # noqa: S603


def build_basemap(
    pbf: Path,
    data_dir: Path,
    *,
    s3_client: Any | None = None,
    bucket: str | None = None,
    runner: Runner | None = None,
    today: date | None = None,
) -> BasemapResult:
    """Run Planetiler, validate the archive, publish it to `data/tiles/` and S3."""
    tiles_dir = data_dir / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)
    built = tiles_dir / BUILD_NAME
    command = planetiler_command(pbf, data_dir)
    log.info("basemap.planetiler", command=" ".join(command))
    code = (runner or run_command)(command)
    if code != 0:
        built.unlink(missing_ok=True)
        raise PlanetilerError(f"Planetiler a ieșit cu codul {code}")
    try:
        header = validate_header(built)
    except InvalidHeaderError:
        built.unlink(missing_ok=True)
        raise
    target = tiles_dir / OUTPUT_NAME
    built.replace(target)  # atomic: Martin never reads a half-written file

    key: str | None = None
    if s3_client is not None:
        stamp = (today or datetime.now(UTC).date()).isoformat()
        key = f"{S3_PREFIX}ro-{stamp}.pmtiles"
        s3_store.upload_file(
            s3_client,
            bucket or tiles_bucket(),
            key,
            target,
            metadata={"attribution": "OpenMapTiles; OpenStreetMap contributors"},
        )
    return BasemapResult(
        path=target,
        size_bytes=target.stat().st_size,
        tiles=int(header.get("addressed_tiles_count", 0)),
        s3_key=key,
    )
