"""Terrain-RGB tiles for Romania: Terrarium-encoded PNG 256×256, written as PMTiles.

The elevation comes only from the local Copernicus mosaic (`data/dem/copernicus-ro.vrt`). Terrarium
stores `(R × 256 + G + B / 256) − 32768` metres; pixels without data get 0 m and are counted.
"""

import math
import warnings
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import numpy as np
import rasterio  # type: ignore[import-untyped]
from numpy.typing import NDArray
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.enums import Resampling  # type: ignore[import-untyped]
from rasterio.io import MemoryFile  # type: ignore[import-untyped]
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from rasterio.warp import reproject, transform_bounds  # type: ignore[import-untyped]

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.log import get_logger

BOUNDS = (19.5, 43.3, 30.5, 48.6)  # min_lon, min_lat, max_lon, max_lat
MIN_ZOOM = 5
MAX_ZOOM = 12
TILE_SIZE = 256
S3_PREFIX = "terrain/"
DEFAULT_TILES_BUCKET = "montaro-tiles"
OUTPUT_NAME = "terrain.pmtiles"
BUILD_NAME = "terrain.build.pmtiles"
DEM_NAME = "copernicus-ro.vrt"
ATTRIBUTION = "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH"
MERCATOR_EXTENT = 20037508.342789244  # half the width of the EPSG:3857 world, in metres
MAX_LAT = 85.0511287798066
OFFSET = 32768.0
MAX_VALUE = 65536.0 - 1.0 / 256  # largest encodable value (elevation + 32768)

log = get_logger("montaro.tiles.terrain")


class TerrainError(Exception):
    exit_code = 1


class DemNotFoundError(TerrainError):
    exit_code = 2


class OutsideCoverageError(TerrainError):
    exit_code = 3


@dataclass(frozen=True)
class TerrainResult:
    path: Path
    size_bytes: int
    tiles: int
    tiles_per_zoom: dict[int, int]
    nodata_pixels: int
    s3_key: str | None


def encode_terrarium(elevation: NDArray[np.floating[Any]]) -> NDArray[np.uint8]:
    """Elevation in metres → uint8 array (3, H, W) with R, G, B; precision 1/256 m."""
    scaled = np.rint((np.asarray(elevation, dtype=np.float64) + OFFSET) * 256.0)
    scaled = np.clip(scaled, 0, MAX_VALUE * 256.0).astype(np.int64)
    rgb = np.empty((3, *scaled.shape), dtype=np.uint8)
    rgb[0] = scaled >> 16
    rgb[1] = (scaled >> 8) & 0xFF
    rgb[2] = scaled & 0xFF
    return rgb


def decode_terrarium(rgb: NDArray[np.uint8]) -> NDArray[np.float64]:
    """(3, H, W) uint8 → elevation in metres."""
    r, g, b = (rgb[i].astype(np.float64) for i in range(3))
    elevation: NDArray[np.float64] = r * 256.0 + g + b / 256.0 - OFFSET
    return elevation


def tile_range(bounds: tuple[float, float, float, float], zoom: int) -> tuple[int, int, int, int]:
    """Inclusive (x_min, x_max, y_min, y_max) of the XYZ tiles covering lon/lat `bounds`."""
    west, south, east, north = bounds
    n = 2**zoom

    def x_of(lon: float) -> int:
        return int(min(n - 1, max(0, math.floor((lon + 180.0) / 360.0 * n))))

    def y_of(lat: float) -> int:
        lat = min(MAX_LAT, max(-MAX_LAT, lat))
        rad = math.radians(lat)
        y = (1.0 - math.asinh(math.tan(rad)) / math.pi) / 2.0
        return int(min(n - 1, max(0, math.floor(y * n))))

    # Tiles whose edge only touches the bounds are not needed: nudge inwards by a hair.
    eps = 1e-9
    return x_of(west + eps), x_of(east - eps), y_of(north - eps), y_of(south + eps)


def tile_transform(zoom: int, x: int, y: int) -> Any:
    size = 2 * MERCATOR_EXTENT / 2**zoom
    return from_origin(
        -MERCATOR_EXTENT + x * size, MERCATOR_EXTENT - y * size, size / TILE_SIZE, size / TILE_SIZE
    )


def coverage_bounds(dem: Any) -> tuple[float, float, float, float]:
    """Intersection of the target bbox and the DEM extent in lon/lat, or `OutsideCoverageError`."""
    west, south, east, north = transform_bounds(dem.crs, "EPSG:4326", *dem.bounds)
    result = (
        max(BOUNDS[0], west),
        max(BOUNDS[1], south),
        min(BOUNDS[2], east),
        min(BOUNDS[3], north),
    )
    if result[0] >= result[2] or result[1] >= result[3]:
        raise OutsideCoverageError("DEM-ul nu acoperă zona țintă")
    return result


def iter_tiles(bounds: tuple[float, float, float, float]) -> Iterator[tuple[int, int, int]]:
    """(zoom, x, y) for every tile in the zoom range, in PMTiles tile-id order."""
    for zoom in range(MIN_ZOOM, MAX_ZOOM + 1):
        x_min, x_max, y_min, y_max = tile_range(bounds, zoom)
        ids = {
            zxy_to_tileid(zoom, x, y): (zoom, x, y)
            for x in range(x_min, x_max + 1)
            for y in range(y_min, y_max + 1)
        }
        for tile_id in sorted(ids):
            yield ids[tile_id]


def render_tile(dem: Any, zoom: int, x: int, y: int) -> tuple[NDArray[np.float32], int]:
    """Bilinear reprojection of the DEM to one tile; returns (metres, number of no-data pixels)."""
    dest = np.full((TILE_SIZE, TILE_SIZE), np.nan, dtype=np.float32)
    reproject(
        source=rasterio.band(dem, 1),
        destination=dest,
        dst_transform=tile_transform(zoom, x, y),
        dst_crs="EPSG:3857",
        resampling=Resampling.bilinear,
        src_nodata=dem.nodata,
        dst_nodata=np.nan,
    )
    missing = ~np.isfinite(dest)
    if dem.nodata is not None:
        missing |= dest == np.float32(dem.nodata)
    dest[missing] = 0.0
    return dest, int(missing.sum())


def png_bytes(rgb: NDArray[np.uint8]) -> bytes:
    profile = {
        "driver": "PNG",
        "dtype": "uint8",
        "count": 3,
        "height": rgb.shape[1],
        "width": rgb.shape[2],
    }
    with MemoryFile() as memory:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rasterio.errors.NotGeoreferencedWarning)
            with memory.open(**profile) as out:
                out.write(rgb)
        return bytes(memory.read())


def build_terrain(
    dem_path: Path,
    data_dir: Path,
    *,
    s3_client: Any | None = None,
    bucket: str | None = None,
    today: date | None = None,
) -> TerrainResult:
    """Render every tile, write `data/tiles/terrain.pmtiles` and optionally upload it to S3."""
    if not dem_path.exists():
        raise DemNotFoundError(f"lipsește {dem_path}: rulează `dem download`")
    tiles_dir = data_dir / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)
    built = tiles_dir / BUILD_NAME
    counts: dict[int, int] = {}
    nodata_pixels = 0
    try:
        with rasterio.open(dem_path) as dem:
            bounds = coverage_bounds(dem)
            with built.open("wb") as handle:
                writer = Writer(handle)  # type: ignore[no-untyped-call]
                for zoom, x, y in iter_tiles(bounds):
                    elevation, missing = render_tile(dem, zoom, x, y)
                    nodata_pixels += missing
                    writer.write_tile(  # type: ignore[no-untyped-call]
                        zxy_to_tileid(zoom, x, y), png_bytes(encode_terrarium(elevation))
                    )
                    counts[zoom] = counts.get(zoom, 0) + 1
                west, south, east, north = bounds
                writer.finalize(  # type: ignore[no-untyped-call]
                    {
                        "tile_type": TileType.PNG,
                        "tile_compression": Compression.NONE,
                        "min_zoom": MIN_ZOOM,
                        "max_zoom": MAX_ZOOM,
                        "min_lon_e7": int(west * 1e7),
                        "min_lat_e7": int(south * 1e7),
                        "max_lon_e7": int(east * 1e7),
                        "max_lat_e7": int(north * 1e7),
                        "center_zoom": MIN_ZOOM,
                        "center_lon_e7": int((west + east) / 2 * 1e7),
                        "center_lat_e7": int((south + north) / 2 * 1e7),
                    },
                    {
                        "name": "terrain",
                        "format": "png",
                        "encoding": "terrarium",
                        "attribution": ATTRIBUTION,
                    },
                )
    except BaseException:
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
            bucket or DEFAULT_TILES_BUCKET,
            key,
            target,
            metadata={"attribution": "Copernicus DEM GLO-30"},
        )
    return TerrainResult(
        path=target,
        size_bytes=target.stat().st_size,
        tiles=sum(counts.values()),
        tiles_per_zoom=counts,
        nodata_pixels=nodata_pixels,
        s3_key=key,
    )
