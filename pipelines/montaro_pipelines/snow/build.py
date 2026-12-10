"""Snow cover raster tiles for Romania's mountains from Copernicus HR-S&I fractional snow cover.

Input: GeoTIFFs of the product (20 m, values 0–100 = share of the pixel covered by snow; every
other value, such as cloud or no data, is "not known"). Output: one RGBA PNG PMTiles (zoom 8–12)
for an image date, and `snow-index.json` with the date, the legend and the attribution.

Three kinds of pixel, never mixed up:
- snow (10–100 %): blue scale, the darker the more snow;
- no snow (below 10 %): transparent;
- not known (cloud, cloud shadow, no image): grey hatching. There is no interpolation over clouds
  and no filling of gaps: a tile pixel is "known" only when at least half of it has a valid sample.

Only the mountains are drawn: pixels below `min_elevation` (Copernicus DEM) are left out. The map is
an estimate from satellite images, not a statement about a trail's safety.
Data: Copernicus Land Monitoring Service, free to use with attribution.
"""

import json
import re
from collections.abc import Callable, Iterator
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
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from rasterio.warp import reproject, transform_bounds  # type: ignore[import-untyped]
from rasterio.errors import WindowError  # type: ignore[import-untyped]
from rasterio.windows import Window, from_bounds, intersection  # type: ignore[import-untyped]

from montaro_pipelines.common.log import get_logger
from montaro_pipelines.snow.source import SnowError
from montaro_pipelines.tiles.slope import png_bytes
from montaro_pipelines.tiles.terrain import (
    BOUNDS,
    DEFAULT_TILES_BUCKET,
    MERCATOR_EXTENT,
    TILE_SIZE,
    tile_range,
)

__all__ = [
    "ATTRIBUTION",
    "INDEX_NAME",
    "SnowBuildResult",
    "SourceRaster",
    "build_snow",
    "classify_codes",
    "colorize",
    "load_source",
]

MIN_ZOOM = 8
MAX_ZOOM = 12
S3_PREFIX = "snow/"
INDEX_NAME = "snow-index.json"
WORK_DIR = "snow"
FILE_CACHE = "public, max-age=86400, immutable"  # a file name (it has the date) never changes
INDEX_CACHE = "public, max-age=300"
FILE_RE = re.compile(r"^snow-(?P<day>\d{8})\.pmtiles$")
DEFAULT_MIN_ELEVATION_M = 600.0
MIN_KNOWN_SHARE = 0.15  # an image with less clear ground than this is not published
SNOW_MIN_PERCENT = 10  # below this the pixel is drawn as "no snow"
NO_DATA = 255  # the product's no-data value; 0–100 is snow, everything else is cloud or unknown
MAX_CODE = 100
KEPT_FILES = 2  # the published day and the one before

ATTRIBUTION = (
    "Contains modified Copernicus Land Monitoring Service information "
    "(High Resolution Snow & Ice Monitoring, derived from Copernicus Sentinel-2 data)"
)
ATTRIBUTION_URL = "https://land.copernicus.eu/en/products/snow"
LICENSE = "Copernicus data policy (free, open, attribution required)"
SOURCE = "Copernicus HR-S&I fractional snow cover, 20 m"

# Snow scale: share of snow in the pixel → RGBA. The same stops go in the index, for the legend.
SNOW_STOPS: tuple[tuple[int, tuple[int, int, int, int]], ...] = (
    (10, (0xCF, 0xE8, 0xFF, 110)),
    (30, (0x9C, 0xCB, 0xFF, 160)),
    (50, (0x5A, 0xA6, 0xF5, 190)),
    (75, (0x2E, 0x7D, 0xE0, 215)),
    (100, (0x1B, 0x4F, 0xB5, 235)),
)
UNKNOWN_RGB = (0x8A, 0x8F, 0x98)
UNKNOWN_FILL_ALPHA = 70
UNKNOWN_HATCH_ALPHA = 150
HATCH_PERIOD = 8  # pixels between hatch lines
HATCH_WIDTH = 2

log = get_logger("montaro.snow")


class SnowBuildError(SnowError):
    exit_code = 1


class DemMissingError(SnowBuildError):
    exit_code = 5


class ImageTooCloudyError(SnowBuildError):
    exit_code = 2


@dataclass(frozen=True)
class SourceRaster:
    """A product clipped to Romania: the codes (0–100 snow, anything else not known)."""

    codes: NDArray[np.uint8]
    transform: Any
    crs: Any
    bounds_3857: tuple[float, float, float, float]


@dataclass(frozen=True)
class SnowBuildResult:
    day: date
    index_path: Path
    file: str
    tiles: int
    size_bytes: int
    known_share: float
    s3_keys: list[str]
    deleted_keys: list[str]
    skipped: bool = False


# --- Source rasters --------------------------------------------------------------------------


def load_source(path: Path) -> SourceRaster:
    """Reads the part of a product that lies inside `BOUNDS`; anything unexpected is an error."""
    with rasterio.open(path) as ds:
        if ds.count < 1 or ds.dtypes[0] != "uint8" or ds.crs is None:
            raise SnowBuildError(f"{path.name}: nu e un raster de zăpadă cu valori uint8 și CRS")
        west, south, east, north = transform_bounds("EPSG:4326", ds.crs, *BOUNDS)
        window = from_bounds(west, south, east, north, ds.transform).round_offsets().round_lengths()
        try:
            window = intersection(window, Window(0, 0, ds.width, ds.height))
        except WindowError as exc:
            raise SnowBuildError(f"{path.name}: produsul nu acoperă România") from exc
        codes = ds.read(1, window=window)
        transform = ds.window_transform(window)
        crs = ds.crs
        bounds = rasterio.windows.bounds(window, ds.transform)
    return SourceRaster(codes, transform, crs, transform_bounds(crs, "EPSG:3857", *bounds))


def classify_codes(
    codes: NDArray[np.uint8],
) -> tuple[NDArray[np.float32], NDArray[np.float32], NDArray[np.float32]]:
    """(snow share where valid else 0, valid 0/1, covered 0/1) as float32, for area averaging."""
    valid = codes <= MAX_CODE
    covered = codes != NO_DATA
    snow = np.where(valid, codes, 0).astype(np.float32)
    return snow, valid.astype(np.float32), covered.astype(np.float32)


def known_share(sources: list[SourceRaster]) -> float:
    """Share of the pixels with an image (not no-data) that are clear (not cloud)."""
    valid = covered = 0
    for source in sources:
        valid += int((source.codes <= MAX_CODE).sum())
        covered += int((source.codes != NO_DATA).sum())
    return valid / covered if covered else 0.0


# --- Tiles -----------------------------------------------------------------------------------


def _tile_geometry(zoom: int, x: int, y: int) -> tuple[Any, tuple[float, float, float, float]]:
    size = 2 * MERCATOR_EXTENT / 2**zoom
    left, top = -MERCATOR_EXTENT + x * size, MERCATOR_EXTENT - y * size
    pixel = size / TILE_SIZE
    return from_origin(left, top, pixel, pixel), (left, top - size, left + size, top)


def _overlaps(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]


def mountain_mask(dem: Any, transform: Any, min_elevation: float) -> NDArray[np.bool_]:
    """Pixels where the highest ground (Copernicus DEM) is at least `min_elevation` metres."""
    out = np.full((TILE_SIZE, TILE_SIZE), np.nan, dtype=np.float32)
    reproject(
        source=rasterio.band(dem, 1),
        destination=out,
        dst_transform=transform,
        dst_crs="EPSG:3857",
        resampling=Resampling.max,
        src_nodata=dem.nodata,
        dst_nodata=np.nan,
    )
    return np.nan_to_num(out, nan=-1e9) >= min_elevation


def tile_snow(
    sources: list[SourceRaster], transform: Any, bounds: tuple[float, float, float, float]
) -> tuple[NDArray[np.float32], NDArray[np.bool_], NDArray[np.bool_]] | None:
    """(snow percent, known, has an image) for one tile, or `None` when no product touches it.

    Each source is averaged into the tile pixel with three bands (snow share of the valid part,
    valid, covered); pixels are then known when at least half of the pixel has a valid sample and
    the valid part is at least half of what the images cover. Nothing is filled in over clouds.
    """
    near = [source for source in sources if _overlaps(source.bounds_3857, bounds)]
    if not near:
        return None
    total = np.zeros((3, TILE_SIZE, TILE_SIZE), dtype=np.float32)
    for source in near:
        snow, valid, covered = classify_codes(source.codes)
        for index, band in enumerate((snow * valid, valid, covered)):
            out = np.zeros((TILE_SIZE, TILE_SIZE), dtype=np.float32)
            reproject(
                source=band,
                destination=out,
                src_transform=source.transform,
                src_crs=source.crs,
                dst_transform=transform,
                dst_crs="EPSG:3857",
                resampling=Resampling.average,
            )
            total[index] += out
    snow_sum, valid_sum, covered_sum = total
    known = (valid_sum >= 0.5) & (valid_sum >= 0.5 * np.maximum(covered_sum, 1e-6))
    percent = np.divide(snow_sum, valid_sum, out=np.zeros_like(snow_sum), where=valid_sum > 0)
    return np.clip(percent, 0.0, 100.0), known, covered_sum > 0


def colorize(
    percent: NDArray[np.float32],
    known: NDArray[np.bool_],
    area: NDArray[np.bool_],
    origin: tuple[int, int],
) -> NDArray[np.uint8]:
    """RGBA uint8 (4, H, W). `area` is where the layer is drawn at all (the mountains).

    Snow takes the scale, no snow stays transparent and not known gets grey hatching, whose lines
    run on global pixel coordinates (`origin` = column, row of the tile's first pixel) so they join
    across tiles. The hatching means "not known" without relying on colour alone.
    """
    height, width = percent.shape
    rgba = np.zeros((4, height, width), dtype=np.uint8)
    xs = np.array([value for value, _ in SNOW_STOPS], dtype=np.float64)
    snow = area & known & (percent >= SNOW_MIN_PERCENT)
    for channel in range(4):
        ys = np.array([color[channel] for _, color in SNOW_STOPS], dtype=np.float64)
        scaled = np.rint(np.interp(percent, xs, ys)).astype(np.uint8)
        rgba[channel][snow] = scaled[snow]
    unknown = area & ~known
    columns = origin[0] + np.arange(width)[None, :]
    rows = origin[1] + np.arange(height)[:, None]
    hatch = ((columns + rows) % HATCH_PERIOD) < HATCH_WIDTH
    for channel, value in enumerate(UNKNOWN_RGB):
        rgba[channel][unknown] = value
    rgba[3][unknown] = np.where(hatch, UNKNOWN_HATCH_ALPHA, UNKNOWN_FILL_ALPHA)[unknown]
    return rgba


def iter_tiles() -> Iterator[tuple[int, int, int]]:
    """(zoom, x, y) for every tile over Romania, in PMTiles tile-id order."""
    for zoom in range(MIN_ZOOM, MAX_ZOOM + 1):
        x_min, x_max, y_min, y_max = tile_range(BOUNDS, zoom)
        ids = {
            zxy_to_tileid(zoom, x, y): (zoom, x, y)
            for x in range(x_min, x_max + 1)
            for y in range(y_min, y_max + 1)
        }
        for tile_id in sorted(ids):
            yield ids[tile_id]


def write_pmtiles(
    sources: list[SourceRaster],
    dem: Any | None,
    min_elevation: float,
    path: Path,
    day: date,
    progress: Callable[[str], None] | None = None,
) -> int:
    """Writes the PMTiles for one image date (atomically); returns the number of tiles."""
    partial = path.with_name(path.name + ".partial")
    tiles = 0
    try:
        with partial.open("wb") as handle:
            writer = Writer(handle)  # type: ignore[no-untyped-call]
            last_zoom = -1
            for zoom, x, y in iter_tiles():
                if zoom != last_zoom:
                    last_zoom = zoom
                    if progress:
                        progress(f"z{zoom}")
                transform, bounds = _tile_geometry(zoom, x, y)
                area = (
                    mountain_mask(dem, transform, min_elevation)
                    if dem is not None
                    else np.ones((TILE_SIZE, TILE_SIZE), dtype=np.bool_)
                )
                if not area.any():
                    continue
                computed = tile_snow(sources, transform, bounds)
                if computed is None:
                    if dem is None:
                        continue  # no image there and no mountain mask: nothing to say
                    percent = np.zeros((TILE_SIZE, TILE_SIZE), dtype=np.float32)
                    known = np.zeros((TILE_SIZE, TILE_SIZE), dtype=np.bool_)
                else:
                    percent, known, has_image = computed
                    if dem is None:
                        area = area & has_image  # no mountain crop: only where there is an image
                rgba = colorize(percent, known, area, (x * TILE_SIZE, y * TILE_SIZE))
                if not rgba[3].any():
                    continue
                writer.write_tile(  # type: ignore[no-untyped-call]
                    zxy_to_tileid(zoom, x, y), png_bytes(rgba)
                )
                tiles += 1
            west, south, east, north = BOUNDS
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
                    "name": "snow",
                    "format": "png",
                    "attribution": ATTRIBUTION,
                    "description": (
                        f"Fractional snow cover, image date {day.isoformat()}. Estimate from "
                        "satellite images; hatching = not known (cloud or no image)."
                    ),
                },
            )
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    partial.replace(path)
    return tiles


# --- Index, upload, cleanup ------------------------------------------------------------------


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def file_name(day: date) -> str:
    return f"snow-{day:%Y%m%d}.pmtiles"


def build_index(
    day: date,
    name: str,
    product_ids: list[str],
    share: float,
    min_elevation: float | None,
    generated: datetime,
) -> dict[str, Any]:
    west, south, east, north = BOUNDS
    return {
        "version": 1,
        "source": SOURCE,
        "image_date": day.isoformat(),
        "product_ids": sorted(product_ids),
        "generated_at": _iso(generated),
        "file": name,
        "attribution": ATTRIBUTION,
        "attribution_url": ATTRIBUTION_URL,
        "license": LICENSE,
        "min_zoom": MIN_ZOOM,
        "max_zoom": MAX_ZOOM,
        "bounds": [west, south, east, north],
        "known_share": round(share, 3),
        "mountain_min_elevation_m": min_elevation,
        "snow_min_percent": SNOW_MIN_PERCENT,
        "legend": {
            "unit": "%",
            "stops": [
                {
                    "value": value,
                    "color": f"#{red:02X}{green:02X}{blue:02X}",
                    "opacity": round(alpha / 255, 3),
                }
                for value, (red, green, blue, alpha) in SNOW_STOPS
            ],
            "unknown_color": "#{:02X}{:02X}{:02X}".format(*UNKNOWN_RGB),
        },
    }


def files_to_delete(names: list[str], current: date) -> set[str]:
    """Files of days older than the previous published day; the current and previous are kept."""
    days = sorted(
        {m["day"] for name in names if (m := FILE_RE.match(name.rsplit("/", 1)[-1]))},
        reverse=True,
    )
    cutoff = f"{current:%Y%m%d}"
    older = [day for day in days if day < cutoff]
    stale = set(older[KEPT_FILES - 1 :])
    return {
        name
        for name in names
        if (m := FILE_RE.match(name.rsplit("/", 1)[-1])) and m["day"] in stale
    }


def published_day(s3_client: Any | None, bucket: str, work: Path) -> str | None:
    """The image date of the index already published (in S3 if configured, else on disk)."""
    try:
        if s3_client is not None:
            body = s3_client.get_object(Bucket=bucket, Key=S3_PREFIX + INDEX_NAME)["Body"].read()
            data = json.loads(body)
        else:
            data = json.loads((work / INDEX_NAME).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001 - a missing or broken index just means "not published"
        return None
    value = data.get("image_date") if isinstance(data, dict) else None
    return value if isinstance(value, str) else None


def _upload(s3_client: Any, bucket: str, key: str, path: Path, ctype: str, cache: str) -> None:
    s3_client.upload_file(
        str(path),
        bucket,
        key,
        ExtraArgs={
            "ContentType": ctype,
            "CacheControl": cache,
            "Metadata": {"attribution": "Copernicus Land Monitoring Service"},
        },
    )


def _cleanup_remote(s3_client: Any, bucket: str, current: date) -> list[str]:
    keys: list[str] = []
    pages = s3_client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=S3_PREFIX)
    for page in pages:
        keys.extend(obj["Key"] for obj in page.get("Contents", []))
    doomed = sorted(files_to_delete(keys, current))
    if doomed:
        s3_client.delete_objects(
            Bucket=bucket, Delete={"Objects": [{"Key": key} for key in doomed], "Quiet": True}
        )
    return doomed


def _cleanup_local(work: Path, current: date) -> None:
    names = [p.name for p in work.glob("snow-*.pmtiles")]
    for name in files_to_delete(names, current):
        (work / name).unlink(missing_ok=True)


# --- Pipeline --------------------------------------------------------------------------------


def build_snow(
    day: date,
    product_ids: list[str],
    product_paths: list[Path],
    data_dir: Path,
    *,
    dem_path: Path | None,
    min_elevation: float = DEFAULT_MIN_ELEVATION_M,
    s3_client: Any | None = None,
    bucket: str | None = None,
    progress: Callable[[str], None] | None = None,
) -> SnowBuildResult:
    """Renders the layer for one image date and publishes it (the index goes last).

    `dem_path=None` skips the mountain crop (only where there are images, over the whole of
    Romania). An image whose clear share is below `MIN_KNOWN_SHARE` is refused, not published.
    """
    bucket = bucket or DEFAULT_TILES_BUCKET
    work = data_dir / "tiles" / WORK_DIR
    work.mkdir(parents=True, exist_ok=True)
    sources = [load_source(path) for path in product_paths]
    share = known_share(sources)
    if share < MIN_KNOWN_SHARE:
        raise ImageTooCloudyError(
            f"imaginea din {day.isoformat()} are doar {share:.0%} teren senin (minim "
            f"{MIN_KNOWN_SHARE:.0%}): nu o public"
        )
    if dem_path is not None and not dem_path.exists():
        raise DemMissingError(
            f"lipsește {dem_path}: rulează `dem download` sau folosește --no-dem"
        )

    name = file_name(day)
    if dem_path is not None:
        with rasterio.open(dem_path) as dem:
            tiles = write_pmtiles(sources, dem, min_elevation, work / name, day, progress)
    else:
        tiles = write_pmtiles(sources, None, min_elevation, work / name, day, progress)

    index = build_index(
        day,
        name,
        product_ids,
        share,
        min_elevation if dem_path is not None else None,
        datetime.now(UTC),
    )
    index_path = work / INDEX_NAME
    partial = index_path.with_name(INDEX_NAME + ".partial")
    partial.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")

    keys: list[str] = []
    deleted: list[str] = []
    if s3_client is not None:
        _upload(
            s3_client, bucket, S3_PREFIX + name, work / name, "application/octet-stream", FILE_CACHE
        )
        keys.append(S3_PREFIX + name)
        # The index goes last, so it only ever points at a file that is already uploaded.
        _upload(s3_client, bucket, S3_PREFIX + INDEX_NAME, partial, "application/json", INDEX_CACHE)
        keys.append(S3_PREFIX + INDEX_NAME)
        deleted = _cleanup_remote(s3_client, bucket, day)
    partial.replace(index_path)
    _cleanup_local(work, day)

    return SnowBuildResult(
        day=day,
        index_path=index_path,
        file=name,
        tiles=tiles,
        size_bytes=(work / name).stat().st_size,
        known_share=share,
        s3_keys=keys,
        deleted_keys=deleted,
    )
