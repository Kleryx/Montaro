"""Slope-angle raster tiles for Romania: RGBA PNG 256×256, zoom 10–15, written as PMTiles.

The angle comes only from the local Copernicus mosaic (`data/dem/copernicus-ro.vrt`). The DEM is
reprojected to EPSG:3857 and the slope is computed in metres with the Horn method; the ground
size of a Web Mercator pixel is `pixel × cos(latitude)`, which is corrected for. Only the angle is
classified: this layer says nothing about avalanche risk. Pixels without data stay transparent
(an invented elevation of 0 m would create fake slopes).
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
from rasterio.errors import WindowError  # type: ignore[import-untyped]
from rasterio.io import MemoryFile  # type: ignore[import-untyped]
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from rasterio.warp import reproject, transform_bounds  # type: ignore[import-untyped]
from rasterio.windows import Window, from_bounds  # type: ignore[import-untyped]

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.log import get_logger
from montaro_pipelines.tiles.terrain import (
    BOUNDS,
    DEFAULT_TILES_BUCKET,
    DEM_NAME,
    MERCATOR_EXTENT,
    TILE_SIZE,
    DemNotFoundError,
    OutsideCoverageError,
    TerrainError,
    coverage_bounds,
    tile_range,
)

__all__ = [
    "BOUNDS",
    "DEM_NAME",
    "DemNotFoundError",
    "NoSlopeError",
    "OutsideCoverageError",
    "SlopeResult",
    "build_slope",
    "classify_slope",
    "slope_degrees",
]

MIN_ZOOM = 10
MAX_ZOOM = 15
S3_PREFIX = "slope/"
OUTPUT_NAME = "slope.pmtiles"
BUILD_NAME = "slope.build.pmtiles"
ATTRIBUTION = "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH"

# (lower bound in degrees, inclusive; RGB). Below the first bound the pixel is transparent.
CLASSES: tuple[tuple[float, tuple[int, int, int]], ...] = (
    (25.0, (0xF2, 0xE9, 0x4E)),
    (30.0, (0xF5, 0xA6, 0x23)),
    (35.0, (0xE8, 0x45, 0x2C)),
    (40.0, (0xB3, 0x1B, 0x9E)),
    (45.0, (0x5E, 0x2C, 0xA5)),
)

log = get_logger("montaro.tiles.slope")


class NoSlopeError(TerrainError):
    exit_code = 4


@dataclass(frozen=True)
class SlopeResult:
    path: Path
    size_bytes: int
    tiles: int
    tiles_per_zoom: dict[int, int]
    skipped_tiles: int
    nodata_pixels: int
    s3_key: str | None


def slope_degrees(
    elevation: NDArray[np.floating[Any]],
    cell_x: NDArray[np.floating[Any]] | float,
    cell_y: NDArray[np.floating[Any]] | float,
) -> NDArray[np.float64]:
    """Horn slope in degrees for the interior of a padded (H+2, W+2) elevation grid.

    `cell_x` and `cell_y` are the ground size of a cell in metres (one value, or one per row).
    Any NaN in the 3×3 neighbourhood, or in the cell itself, gives NaN. The result is (H, W).
    """
    z = np.asarray(elevation, dtype=np.float64)
    a, b, c = z[:-2, :-2], z[:-2, 1:-1], z[:-2, 2:]
    d, f = z[1:-1, :-2], z[1:-1, 2:]
    g, h, i = z[2:, :-2], z[2:, 1:-1], z[2:, 2:]
    dz_dx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8.0 * np.asarray(cell_x))
    dz_dy = ((g + 2 * h + i) - (a + 2 * b + c)) / (8.0 * np.asarray(cell_y))
    angle: NDArray[np.float64] = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy)))
    angle[np.isnan(z[1:-1, 1:-1])] = np.nan  # a cell without data has no slope either
    return angle


def classify_slope(angle: NDArray[np.floating[Any]]) -> NDArray[np.uint8]:
    """Angles in degrees → RGBA uint8 (4, H, W); under 25° and NaN are fully transparent."""
    rgba = np.zeros((4, *angle.shape), dtype=np.uint8)
    for lower, (red, green, blue) in CLASSES:
        mask = np.nan_to_num(angle, nan=-1.0) >= lower  # later classes overwrite earlier ones
        rgba[0][mask], rgba[1][mask], rgba[2][mask], rgba[3][mask] = red, green, blue, 255
    return rgba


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


def _touches_nodata(dem: Any, transform: Any, shape: tuple[int, ...]) -> NDArray[np.bool_]:
    """Pixels of the tile grid whose bilinear footprint includes a no-data pixel of the DEM."""
    none = np.zeros(shape, dtype=bool)
    left, top = transform * (0, 0)
    right, bottom = transform * (shape[1], shape[0])
    west, south, east, north = transform_bounds(
        "EPSG:3857", dem.crs, left, bottom, right, top, densify_pts=21
    )
    window = from_bounds(west, south, east, north, transform=dem.transform)
    window = Window(
        math.floor(window.col_off) - 2,
        math.floor(window.row_off) - 2,
        math.ceil(window.width) + 5,
        math.ceil(window.height) + 5,
    )
    try:
        window = window.intersection(Window(0, 0, dem.width, dem.height))
    except WindowError:
        return none
    values = dem.read(1, window=window)
    nodata = values == np.float32(dem.nodata)
    if not nodata.any():
        return none
    # Interpolating a 0/1 mask is exactly 0 where no no-data pixel contributes (any weight counts).
    weight = np.zeros(shape, dtype=np.float32)
    reproject(
        source=nodata.astype(np.float32),
        destination=weight,
        src_transform=dem.window_transform(window),
        src_crs=dem.crs,
        dst_transform=transform,
        dst_crs="EPSG:3857",
        resampling=Resampling.bilinear,
    )
    touched: NDArray[np.bool_] = weight > 1e-6
    return touched


def render_tile(dem: Any, zoom: int, x: int, y: int) -> tuple[NDArray[np.uint8], int]:
    """RGBA tile (4, 256, 256) and the number of no-data pixels.

    The DEM is reprojected (bilinear) on the tile grid plus a 1-pixel border, so the slope at the
    tile edges uses the real neighbours and tiles join without seams.
    """
    size = 2 * MERCATOR_EXTENT / 2**zoom
    pixel = size / TILE_SIZE
    transform = from_origin(
        -MERCATOR_EXTENT + x * size - pixel, MERCATOR_EXTENT - y * size + pixel, pixel, pixel
    )
    padded = np.full((TILE_SIZE + 2, TILE_SIZE + 2), np.nan, dtype=np.float32)
    # Elevation: plain bilinear interpolation of the raw values. GDAL's no-data aware path adds
    # noise of tens of centimetres to the whole tile, enough to bend the slope, so it is not used.
    reproject(
        source=rasterio.band(dem, 1),
        destination=padded,
        dst_transform=transform,
        dst_crs="EPSG:3857",
        resampling=Resampling.bilinear,
        src_nodata=None,
        dst_nodata=np.nan,
    )
    missing = ~np.isfinite(padded)
    if dem.nodata is not None:
        missing |= padded == np.float32(dem.nodata)
        missing |= _touches_nodata(dem, transform, padded.shape)
    padded[missing] = np.nan

    # Web Mercator stretches distances by 1 / cos(latitude): convert pixel size to ground metres.
    rows = MERCATOR_EXTENT - y * size + pixel / 2 - (np.arange(TILE_SIZE) + 1) * pixel
    lat = np.degrees(2 * np.arctan(np.exp(rows / (MERCATOR_EXTENT / math.pi))) - math.pi / 2)
    ground = pixel * np.cos(np.radians(lat))
    angle = slope_degrees(padded, ground[:, None], ground[:, None])
    return classify_slope(angle), int(np.isnan(padded[1:-1, 1:-1]).sum())


def png_bytes(rgba: NDArray[np.uint8]) -> bytes:
    profile = {
        "driver": "PNG",
        "dtype": "uint8",
        "count": 4,
        "height": rgba.shape[1],
        "width": rgba.shape[2],
    }
    with MemoryFile() as memory:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rasterio.errors.NotGeoreferencedWarning)
            with memory.open(**profile) as out:
                out.write(rgba)
        return bytes(memory.read())


def build_slope(
    dem_path: Path,
    data_dir: Path,
    *,
    s3_client: Any | None = None,
    bucket: str | None = None,
    today: date | None = None,
) -> SlopeResult:
    """Render every tile, write `data/tiles/slope.pmtiles` and optionally upload it to S3.

    Tiles with no pixel at 25° or more are not written: the style shows nothing there either.
    """
    if not dem_path.exists():
        raise DemNotFoundError(f"lipsește {dem_path}: rulează `dem download`")
    tiles_dir = data_dir / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)
    built = tiles_dir / BUILD_NAME
    counts: dict[int, int] = {}
    skipped = 0
    nodata_pixels = 0
    try:
        with rasterio.open(dem_path) as dem:
            bounds = coverage_bounds(dem)
            with built.open("wb") as handle:
                writer = Writer(handle)  # type: ignore[no-untyped-call]
                for zoom, x, y in iter_tiles(bounds):
                    rgba, missing = render_tile(dem, zoom, x, y)
                    nodata_pixels += missing
                    if not rgba[3].any():
                        skipped += 1
                        continue
                    writer.write_tile(  # type: ignore[no-untyped-call]
                        zxy_to_tileid(zoom, x, y), png_bytes(rgba)
                    )
                    counts[zoom] = counts.get(zoom, 0) + 1
                if not counts:
                    raise NoSlopeError("DEM-ul nu are nicio pantă de cel puțin 25° în zona țintă")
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
                        "name": "slope",
                        "format": "png",
                        "attribution": ATTRIBUTION,
                        "description": "Slope angle computed from the DEM; not an avalanche risk.",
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
    return SlopeResult(
        path=target,
        size_bytes=target.stat().st_size,
        tiles=sum(counts.values()),
        tiles_per_zoom=counts,
        skipped_tiles=skipped,
        nodata_pixels=nodata_pixels,
        s3_key=key,
    )
