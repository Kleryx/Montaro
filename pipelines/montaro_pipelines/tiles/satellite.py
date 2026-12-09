"""Satellite base map from EOX Sentinel-2 cloudless 2016 (#643): a one-off copy for Romania.

The 2016 layer (`s2cloudless_3857`) is CC BY 4.0 according to the EOX WMTS metadata; the later
years are CC BY-NC-SA and are never used. The tiles are downloaded once, politely (one request at
a time, with a pause), into a local cache so an interrupted run resumes where it stopped, then
written to `data/tiles/satellite.pmtiles`. Browsers never call EOX: the file is served from R2
through Martin.
"""

import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import httpx
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.http import make_client, with_retries
from montaro_pipelines.common.log import get_logger
from montaro_pipelines.tiles.terrain import (
    BOUNDS,
    DEFAULT_TILES_BUCKET,
    TerrainError,
    tile_range,
)

__all__ = [
    "ATTRIBUTION",
    "SatelliteResult",
    "build_satellite",
    "count_tiles",
    "iter_tiles",
]

# The only year we may use (CC BY 4.0). Never point this at 2018 or later (CC BY-NC-SA).
LAYER = "s2cloudless_3857"
URL_TEMPLATE = (
    "https://tiles.maps.eox.at/wmts/1.0.0/" + LAYER + "/default/g/{z}/{y}/{x}.jpg"
)
# The EOX text for the 2016 layer (WMTS capabilities, checked 2026-12-09); the mosaic also uses
# 2017 scenes, so the Copernicus note names both years, as #643 asks. Same text in map-style.
ATTRIBUTION = (
    "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH "
    "(Contains modified Copernicus Sentinel data 2016 & 2017)"
)
LICENSE = "CC BY 4.0"
MIN_ZOOM = 5
MAX_ZOOM = 14
# A pause between requests: a one-off copy must not load the free EOX service.
DEFAULT_DELAY_S = 0.1
S3_PREFIX = "satellite/"
OUTPUT_NAME = "satellite.pmtiles"
BUILD_NAME = "satellite.build.pmtiles"
CACHE_DIR = "satellite-cache"

log = get_logger("montaro.tiles.satellite")


class LicenseNotConfirmedError(TerrainError):
    exit_code = 5


class NoImageryError(TerrainError):
    exit_code = 4


@dataclass(frozen=True)
class SatelliteResult:
    path: Path
    size_bytes: int
    tiles: int
    tiles_per_zoom: dict[int, int]
    downloaded: int
    missing: int
    s3_key: str | None


def iter_tiles(
    bounds: tuple[float, float, float, float] = BOUNDS,
    min_zoom: int = MIN_ZOOM,
    max_zoom: int = MAX_ZOOM,
) -> Iterator[tuple[int, int, int]]:
    """(zoom, x, y) for every tile over `bounds`, in PMTiles tile-id order."""
    for zoom in range(min_zoom, max_zoom + 1):
        x_min, x_max, y_min, y_max = tile_range(bounds, zoom)
        ids = {
            zxy_to_tileid(zoom, x, y): (zoom, x, y)
            for x in range(x_min, x_max + 1)
            for y in range(y_min, y_max + 1)
        }
        for tile_id in sorted(ids):
            yield ids[tile_id]


def count_tiles(
    bounds: tuple[float, float, float, float] = BOUNDS,
    min_zoom: int = MIN_ZOOM,
    max_zoom: int = MAX_ZOOM,
) -> int:
    total = 0
    for zoom in range(min_zoom, max_zoom + 1):
        x_min, x_max, y_min, y_max = tile_range(bounds, zoom)
        total += (x_max - x_min + 1) * (y_max - y_min + 1)
    return total


def _cache_path(cache: Path, zoom: int, x: int, y: int) -> Path:
    return cache / str(zoom) / str(x) / f"{y}.jpg"


def _fetch(client: httpx.Client, zoom: int, x: int, y: int) -> bytes | None:
    """The JPEG of one tile; `None` when EOX has no tile there (404)."""

    def get() -> bytes | None:
        response = client.get(URL_TEMPLATE.format(z=zoom, x=x, y=y))
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.content

    return with_retries(get)


def build_satellite(
    data_dir: Path,
    *,
    license_confirmed: bool,
    max_zoom: int = MAX_ZOOM,
    bounds: tuple[float, float, float, float] = BOUNDS,
    delay_s: float = DEFAULT_DELAY_S,
    client: httpx.Client | None = None,
    s3_client: Any | None = None,
    bucket: str | None = None,
    today: date | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> SatelliteResult:
    """Download (or reuse from the cache) every tile, write the PMTiles, optionally upload it."""
    if not license_confirmed:
        raise LicenseNotConfirmedError(
            "licența EOX nu e confirmată de un om: vezi issue-ul Human-todo pentru satelit, "
            "apoi rulează din nou cu --confirm-license"
        )
    if not MIN_ZOOM <= max_zoom <= MAX_ZOOM:
        raise ValueError(f"max_zoom trebuie să fie între {MIN_ZOOM} și {MAX_ZOOM}")
    tiles_dir = data_dir / "tiles"
    cache = tiles_dir / CACHE_DIR
    tiles_dir.mkdir(parents=True, exist_ok=True)
    built = tiles_dir / BUILD_NAME
    total = count_tiles(bounds, MIN_ZOOM, max_zoom)
    log.info("satellite.start", tiles=total, max_zoom=max_zoom)

    counts: dict[int, int] = {}
    downloaded = 0
    missing = 0
    own_client = client is None
    http = client or make_client()
    try:
        with built.open("wb") as handle:
            writer = Writer(handle)  # type: ignore[no-untyped-call]
            for index, (zoom, x, y) in enumerate(iter_tiles(bounds, MIN_ZOOM, max_zoom), 1):
                path = _cache_path(cache, zoom, x, y)
                data: bytes | None
                if path.exists():
                    data = path.read_bytes() or None  # an empty file marks a known 404
                else:
                    data = _fetch(http, zoom, x, y)
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(data or b"")
                    downloaded += 1
                    if delay_s > 0:
                        sleep(delay_s)
                if data is None:
                    missing += 1
                else:
                    writer.write_tile(zxy_to_tileid(zoom, x, y), data)  # type: ignore[no-untyped-call]
                    counts[zoom] = counts.get(zoom, 0) + 1
                if index % 5000 == 0:
                    log.info("satellite.progress", done=index, total=total)
            if not counts:
                raise NoImageryError("EOX n-a întors nicio imagine pentru zona țintă")
            west, south, east, north = bounds
            writer.finalize(  # type: ignore[no-untyped-call]
                {
                    "tile_type": TileType.JPEG,
                    "tile_compression": Compression.NONE,
                    "min_zoom": MIN_ZOOM,
                    "max_zoom": max_zoom,
                    "min_lon_e7": int(west * 1e7),
                    "min_lat_e7": int(south * 1e7),
                    "max_lon_e7": int(east * 1e7),
                    "max_lat_e7": int(north * 1e7),
                    "center_zoom": 7,
                    "center_lon_e7": int((west + east) / 2 * 1e7),
                    "center_lat_e7": int((south + north) / 2 * 1e7),
                },
                {
                    "name": "satellite",
                    "format": "jpg",
                    "attribution": ATTRIBUTION,
                    "license": LICENSE,
                    "description": "Sentinel-2 cloudless 2016 by EOX, a copy for Romania.",
                },
            )
    except BaseException:
        built.unlink(missing_ok=True)
        raise
    finally:
        if own_client:
            http.close()
    target = tiles_dir / OUTPUT_NAME
    built.replace(target)  # atomic: Martin never reads a half-written file

    key: str | None = None
    if s3_client is not None:
        stamp = (today or datetime.now(UTC).date()).isoformat()
        key = f"{S3_PREFIX}ro-{stamp}.pmtiles"
        s3_store.upload_file(
            s3_client,
            bucket or DEFAULT_TILES_BUCKET,
            key,
            target,
            metadata={"attribution": "EOxCloudless 2016 (CC BY 4.0)"},
        )
    return SatelliteResult(
        path=target,
        size_bytes=target.stat().st_size,
        tiles=sum(counts.values()),
        tiles_per_zoom=counts,
        downloaded=downloaded,
        missing=missing,
        s3_key=key,
    )
