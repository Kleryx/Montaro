"""Our own cloud-free Sentinel-2 mosaic for Romania (#644), replacing the EOX 2016 layer (#643).

Scenes: Copernicus Sentinel-2 L2A as Cloud-Optimized GeoTIFFs in the public AWS bucket
`sentinel-cogs` (AWS Registry of Open Data, no account, not "requester pays"), found through the
public Element 84 Earth Search STAC API. Only the parts each tile needs are read (HTTP ranges).

For every zoom-14 tile the summer scenes with the fewest clouds are reprojected to Web Mercator.
The scene classification band (SCL) drops clouds, cloud shadows and saturated pixels, and every
pixel gets the median of the clear samples: natural colours (the `visual`/TCI band), no clouds.
Zooms 5–13 are built from the zoom-14 tiles. Tiles are saved as they are made in
`data/tiles/sentinel2-work/<year>/`, so a stopped run (or the next `--bbox` area) continues where
it was; the PMTiles is then written from everything saved so far.
"""

import json
import os
import shutil
import time
import warnings
from collections.abc import Callable, Iterator
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import rasterio  # type: ignore[import-untyped]
import rasterio.errors  # type: ignore[import-untyped]
from numpy.typing import NDArray
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.enums import Resampling  # type: ignore[import-untyped]
from rasterio.io import MemoryFile  # type: ignore[import-untyped]
from rasterio.warp import reproject  # type: ignore[import-untyped]

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.http import make_client, with_retries
from montaro_pipelines.common.log import get_logger
from montaro_pipelines.tiles.terrain import (
    BOUNDS,
    DEFAULT_TILES_BUCKET,
    TILE_SIZE,
    TerrainError,
    tile_range,
    tile_transform,
)

__all__ = [
    "MosaicResult",
    "attribution_for",
    "build_mosaic",
    "search_scenes",
]

STAC_URL = "https://earth-search.aws.element84.com/v1/search"
COLLECTION = "sentinel-2-l2a"
MIN_ZOOM = 5
MAX_ZOOM = 14
# Zoom-10 areas: one STAC search each, saved with the work.
CHUNK_ZOOM = 10
SUMMER = ("06-01", "08-31")
DEFAULT_MAX_CLOUD = 30.0
# Enough clear samples for a median that hides what the SCL mask misses.
WANTED_SAMPLES = 3
MAX_SCENES_PER_TILE = 8
# SCL classes kept: dark areas (mountain shade), vegetation, bare soil, water, unclassified,
# snow. Dropped: no data, saturated, cloud shadow, clouds (medium, high), cirrus.
CLEAR_CLASSES = np.array([2, 4, 5, 6, 7, 11], dtype=np.uint8)
JPEG_QUALITY = 85
S3_PREFIX = "satellite/"
OUTPUT_NAME = "satellite.pmtiles"
BUILD_NAME = "satellite.build.pmtiles"
WORK_DIR = "sentinel2-work"
LICENSE = "Copernicus Sentinel data: free and open, commercial use allowed, with attribution"

# Remote COG reads: no directory listings, only .tif, ranges merged.
GDAL_ENV: dict[str, str | int] = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
    "GDAL_HTTP_MULTIRANGE": "YES",
    "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES": "YES",
    "GDAL_HTTP_MAX_RETRY": "5",
    "GDAL_HTTP_RETRY_DELAY": "2",
    "VSI_CACHE": "TRUE",
    "GDAL_CACHEMAX": 512,
}

log = get_logger("montaro.tiles.sentinel2")


class NoScenesError(TerrainError):
    exit_code = 4


@dataclass(frozen=True)
class Scene:
    id: str
    cloud_cover: float
    bbox: tuple[float, float, float, float]
    visual: str
    scl: str


@dataclass(frozen=True)
class MosaicResult:
    path: Path
    size_bytes: int
    tiles: int
    tiles_per_zoom: dict[int, int]
    rendered: int
    empty: int
    scenes: int
    s3_key: str | None


def attribution_for(year: int) -> str:
    """The attribution Copernicus asks for, with the year of the scenes."""
    return f"Contains modified Copernicus Sentinel data {year}"


def _intersects(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def tile_lonlat_bounds(zoom: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2**zoom

    def lat(row: int) -> float:
        return float(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * row / n)))))

    return (x / n * 360.0 - 180.0, lat(y + 1), (x + 1) / n * 360.0 - 180.0, lat(y))


def search_scenes(
    client: httpx.Client,
    bbox: tuple[float, float, float, float],
    year: int,
    max_cloud: float = DEFAULT_MAX_CLOUD,
    limit: int = 60,
) -> list[Scene]:
    """Summer L2A scenes over `bbox` with less than `max_cloud`% clouds, fewest clouds first."""
    body = {
        "collections": [COLLECTION],
        "bbox": list(bbox),
        "datetime": f"{year}-{SUMMER[0]}T00:00:00Z/{year}-{SUMMER[1]}T23:59:59Z",
        "query": {"eo:cloud_cover": {"lt": max_cloud}},
        "sortby": [{"field": "properties.eo:cloud_cover", "direction": "asc"}],
        "limit": limit,
    }

    def post() -> dict[str, Any]:
        response = client.post(STAC_URL, json=body)
        response.raise_for_status()
        data: dict[str, Any] = response.json()
        return data

    scenes: list[Scene] = []
    for feature in with_retries(post).get("features", []):
        assets = feature.get("assets", {})
        visual = assets.get("visual", {}).get("href")
        scl = assets.get("scl", {}).get("href")
        if not visual or not scl:
            continue
        scenes.append(
            Scene(
                id=feature["id"],
                cloud_cover=float(feature["properties"].get("eo:cloud_cover", 100.0)),
                bbox=tuple(feature["bbox"][:4]),  # type: ignore[arg-type]
                visual=visual,
                scl=scl,
            )
        )
    return scenes


class _Sources:
    """Open remote datasets, kept for the tiles of one zoom-10 area."""

    def __init__(self) -> None:
        self._open: dict[str, Any] = {}

    def get(self, href: str) -> Any:
        if href not in self._open:
            self._open[href] = rasterio.open(href)
        return self._open[href]

    def warp(
        self, href: str, bands: list[int], zoom: int, x: int, y: int, method: Any
    ) -> NDArray[Any]:
        """`_warp` on a remote dataset, reopened and retried when a read comes back short."""
        for attempt, delay in enumerate((5, 20, 60, 0)):
            try:
                return _warp(self.get(href), bands, zoom, x, y, method)
            except rasterio.errors.RasterioError:
                dataset = self._open.pop(href, None)
                if dataset is not None:
                    dataset.close()
                if attempt == 3:
                    raise
                time.sleep(delay)
        raise AssertionError("unreachable")

    def close(self) -> None:
        for dataset in self._open.values():
            dataset.close()
        self._open.clear()


def _warp(dataset: Any, bands: list[int], zoom: int, x: int, y: int, method: Any) -> NDArray[Any]:
    out = np.zeros((len(bands), TILE_SIZE, TILE_SIZE), dtype=np.uint8)
    reproject(
        source=rasterio.band(dataset, bands),
        destination=out,
        src_nodata=0,
        dst_nodata=0,
        dst_transform=tile_transform(zoom, x, y),
        dst_crs="EPSG:3857",
        resampling=method,
    )
    return out


def render_tile(
    sources: _Sources, scenes: list[Scene], zoom: int, x: int, y: int
) -> NDArray[np.uint8] | None:
    """The cloud-free RGB (3×256×256) of one tile, or `None` when no scene covers it."""
    area = tile_lonlat_bounds(zoom, x, y)
    samples: list[NDArray[np.uint8]] = []
    masks: list[NDArray[np.bool_]] = []
    fallback: NDArray[np.uint8] | None = None
    for scene in scenes:
        if not _intersects(scene.bbox, area):
            continue
        rgb = sources.warp(scene.visual, [1, 2, 3], zoom, x, y, Resampling.bilinear)
        has_data = rgb.any(axis=0)
        if not has_data.any():
            continue
        scl = sources.warp(scene.scl, [1], zoom, x, y, Resampling.nearest)[0]
        clear = has_data & np.isin(scl, CLEAR_CLASSES)
        if fallback is None:
            fallback = rgb
        else:
            gap = ~fallback.any(axis=0) & has_data
            fallback[:, gap] = rgb[:, gap]
        samples.append(rgb)
        masks.append(clear)
        counts = np.sum(masks, axis=0)
        if counts.min() >= WANTED_SAMPLES or len(samples) >= MAX_SCENES_PER_TILE:
            break
    if fallback is None:
        return None
    stack = np.stack(samples).astype(np.float32)
    clear_stack = np.stack(masks)[:, None, :, :]
    stack[~np.broadcast_to(clear_stack, stack.shape)] = np.nan
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # all-NaN pixels: filled below
        median = np.nanmedian(stack, axis=0)
    missing = np.isnan(median)
    median[missing] = fallback[missing]
    return np.clip(np.rint(median), 0, 255).astype(np.uint8)


def jpeg_bytes(rgb: NDArray[np.uint8]) -> bytes:
    profile = {
        "driver": "JPEG",
        "dtype": "uint8",
        "count": 3,
        "height": rgb.shape[1],
        "width": rgb.shape[2],
        "quality": JPEG_QUALITY,
    }
    with MemoryFile() as memory:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rasterio.errors.NotGeoreferencedWarning)
            with memory.open(**profile) as out:
                out.write(rgb)
        return bytes(memory.read())


def jpeg_pixels(data: bytes) -> NDArray[np.uint8]:
    with MemoryFile(data) as memory:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rasterio.errors.NotGeoreferencedWarning)
            with memory.open() as source:
                pixels: NDArray[np.uint8] = source.read()
    return pixels


def _tile_path(work: Path, zoom: int, x: int, y: int) -> Path:
    return work / str(zoom) / str(x) / f"{y}.jpg"


def _save(path: Path, data: bytes) -> None:
    """Write atomically: a stopped run never leaves half a tile (an empty file means no data)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".part")
    partial.write_bytes(data)
    partial.replace(path)


def _clip(
    bounds: tuple[float, float, float, float], bbox: tuple[float, float, float, float] | None
) -> tuple[float, float, float, float]:
    if bbox is None:
        return bounds
    clipped = (
        max(bounds[0], bbox[0]),
        max(bounds[1], bbox[1]),
        min(bounds[2], bbox[2]),
        min(bounds[3], bbox[3]),
    )
    if clipped[0] >= clipped[2] or clipped[1] >= clipped[3]:
        raise ValueError("zona cerută e în afara României")
    return clipped


def _chunks(area: tuple[float, float, float, float]) -> Iterator[tuple[int, int]]:
    x_min, x_max, y_min, y_max = tile_range(area, CHUNK_ZOOM)
    for x in range(x_min, x_max + 1):
        for y in range(y_min, y_max + 1):
            yield x, y


def _children_in(
    chunk: tuple[int, int], area: tuple[float, float, float, float]
) -> Iterator[tuple[int, int]]:
    shift = MAX_ZOOM - CHUNK_ZOOM
    x_min, x_max, y_min, y_max = tile_range(area, MAX_ZOOM)
    for x in range(max(x_min, chunk[0] << shift), min(x_max, ((chunk[0] + 1) << shift) - 1) + 1):
        for y in range(
            max(y_min, chunk[1] << shift), min(y_max, ((chunk[1] + 1) << shift) - 1) + 1
        ):
            yield x, y


def _chunk_scenes(
    client: httpx.Client, work: Path, chunk: tuple[int, int], year: int, max_cloud: float
) -> list[Scene]:
    """The scenes of one zoom-10 area, searched once and saved with the work."""
    path = work / "scenes" / f"{chunk[0]}_{chunk[1]}.json"
    if path.exists():
        return [Scene(**{**s, "bbox": tuple(s["bbox"])}) for s in json.loads(path.read_text())]
    scenes = search_scenes(client, tile_lonlat_bounds(CHUNK_ZOOM, *chunk), year, max_cloud)
    _save(path, json.dumps([s.__dict__ for s in scenes]).encode())
    return scenes


def _render_chunk(
    work: Path,
    chunk: tuple[int, int],
    area: tuple[float, float, float, float],
    year: int,
    max_cloud: float,
    client: httpx.Client | None = None,
) -> tuple[int, int, list[str]]:
    """Render the missing zoom-14 tiles of one zoom-10 area: (rendered, empty, scene ids).

    A top-level function so that it runs in a worker process with its own HTTP client and
    remote datasets."""
    rendered = empty = 0
    own_client = client is None
    http = client or make_client()
    sources = _Sources()
    try:
        with rasterio.Env(**GDAL_ENV):
            todo = [
                (x, y)
                for x, y in _children_in(chunk, area)
                if not _tile_path(work, MAX_ZOOM, x, y).exists()
            ]
            scenes = _chunk_scenes(http, work, chunk, year, max_cloud) if todo else []
            for x, y in todo:
                rgb = render_tile(sources, scenes, MAX_ZOOM, x, y) if scenes else None
                if rgb is None:
                    _save(_tile_path(work, MAX_ZOOM, x, y), b"")
                    empty += 1
                else:
                    _save(_tile_path(work, MAX_ZOOM, x, y), jpeg_bytes(rgb))
                    rendered += 1
    finally:
        sources.close()
        if own_client:
            http.close()
    return rendered, empty, [scene.id for scene in scenes]


def _build_parent(work: Path, zoom: int, x: int, y: int) -> bool:
    """Zoom `zoom` tile from its four children (average of 2×2 pixels); False when all are empty."""
    canvas = np.zeros((3, 2 * TILE_SIZE, 2 * TILE_SIZE), dtype=np.uint8)
    found = False
    for dx in (0, 1):
        for dy in (0, 1):
            child = _tile_path(work, zoom + 1, 2 * x + dx, 2 * y + dy)
            if not child.exists() or child.stat().st_size == 0:
                continue
            canvas[:, dy * TILE_SIZE : (dy + 1) * TILE_SIZE, dx * TILE_SIZE : (dx + 1) * TILE_SIZE] = (
                jpeg_pixels(child.read_bytes())
            )
            found = True
    target = _tile_path(work, zoom, x, y)
    if not found:
        _save(target, b"")
        return False
    small = canvas.reshape(3, TILE_SIZE, 2, TILE_SIZE, 2).astype(np.uint16).mean(axis=(2, 4))
    _save(target, jpeg_bytes(np.rint(small).astype(np.uint8)))
    return True


def _write_pmtiles(work: Path, target: Path, built: Path, year: int) -> dict[int, int]:
    counts: dict[int, int] = {}
    entries: list[tuple[int, Path]] = []
    for zoom in range(MIN_ZOOM, MAX_ZOOM + 1):
        for path in (work / str(zoom)).glob("*/*.jpg"):
            if path.stat().st_size == 0:
                continue
            x, y = int(path.parent.name), int(path.stem)
            entries.append((zxy_to_tileid(zoom, x, y), path))
            counts[zoom] = counts.get(zoom, 0) + 1
    if not entries:
        raise NoScenesError("nicio imagine Sentinel-2 în zona cerută")
    entries.sort()
    west, south, east, north = BOUNDS
    try:
        with built.open("wb") as handle:
            writer = Writer(handle)  # type: ignore[no-untyped-call]
            for tile_id, path in entries:
                writer.write_tile(tile_id, path.read_bytes())  # type: ignore[no-untyped-call]
            writer.finalize(  # type: ignore[no-untyped-call]
                {
                    "tile_type": TileType.JPEG,
                    "tile_compression": Compression.NONE,
                    "min_zoom": min(counts),
                    "max_zoom": max(counts),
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
                    "attribution": attribution_for(year),
                    "description": f"Cloud-free Sentinel-2 L2A mosaic, summer {year}, Romania.",
                    "year": year,
                },
            )
    except BaseException:
        built.unlink(missing_ok=True)
        raise
    built.replace(target)  # atomic: Martin never reads a half-written file
    return counts


def build_mosaic(
    data_dir: Path,
    year: int,
    *,
    bbox: tuple[float, float, float, float] | None = None,
    max_cloud: float = DEFAULT_MAX_CLOUD,
    fresh: bool = False,
    workers: int | None = None,
    client: httpx.Client | None = None,
    s3_client: Any | None = None,
    bucket: str | None = None,
    today: date | None = None,
    progress: Callable[[str], None] | None = None,
) -> MosaicResult:
    """Render the zoom-14 tiles of `bbox` (default: Romania), rebuild zooms 5–13 over it, then
    write `data/tiles/satellite.pmtiles` from every tile saved for `year`."""
    area = _clip(BOUNDS, bbox)
    tiles_dir = data_dir / "tiles"
    work = tiles_dir / WORK_DIR / str(year)
    if fresh and work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True, exist_ok=True)
    say = progress or (lambda message: log.info("sentinel2.progress", message=message))
    workers = workers or min(8, os.cpu_count() or 1)

    rendered = empty = 0
    scene_ids: set[str] = set()
    chunks = [
        chunk
        for chunk in _chunks(area)
        if any(not _tile_path(work, MAX_ZOOM, x, y).exists() for x, y in _children_in(chunk, area))
    ]
    say(f"{len(chunks)} zone de lucru (zoom 10) de făcut")
    jobs = [(work, chunk, area, year, max_cloud) for chunk in chunks]
    if workers <= 1 or client is not None:
        results: Iterator[tuple[int, int, list[str]]] = (
            _render_chunk(*job, client=client) for job in jobs
        )
        for index, (done, none, ids) in enumerate(results, 1):
            rendered, empty = rendered + done, empty + none
            scene_ids.update(ids)
            say(f"zona {index}/{len(chunks)}: {done + none} tile-uri, {len(ids)} scene")
    else:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_render_chunk, *job) for job in jobs]
            for index, future in enumerate(as_completed(futures), 1):
                done, none, ids = future.result()
                rendered, empty = rendered + done, empty + none
                scene_ids.update(ids)
                say(f"zona {index}/{len(chunks)}: {done + none} tile-uri, {len(ids)} scene")

    for zoom in range(MAX_ZOOM - 1, MIN_ZOOM - 1, -1):
        x_min, x_max, y_min, y_max = tile_range(area, zoom)
        for x in range(x_min, x_max + 1):
            for y in range(y_min, y_max + 1):
                _build_parent(work, zoom, x, y)
    say("zoom 5–13 refăcute din zoom 14")

    target = tiles_dir / OUTPUT_NAME
    counts = _write_pmtiles(work, target, tiles_dir / BUILD_NAME, year)

    key: str | None = None
    if s3_client is not None:
        stamp = (today or datetime.now(UTC).date()).isoformat()
        key = f"{S3_PREFIX}sentinel2-{year}-ro-{stamp}.pmtiles"
        s3_store.upload_file(
            s3_client,
            bucket or DEFAULT_TILES_BUCKET,
            key,
            target,
            metadata={"attribution": attribution_for(year)},
        )
    return MosaicResult(
        path=target,
        size_bytes=target.stat().st_size,
        tiles=sum(counts.values()),
        tiles_per_zoom=counts,
        rendered=rendered,
        empty=empty,
        scenes=len(scene_ids),
        s3_key=key,
    )


def default_year() -> int:
    """The last summer that is over."""
    today = datetime.now(UTC).date()
    return today.year if today.month >= 10 else today.year - 1

