"""Weather raster tiles for Romania from the ECMWF open data forecast (IFS, 0.25°, GRIB2).

For the latest IFS run this reads, by HTTP range, only the surface fields it needs (2 m
temperature, 10 m wind, total precipitation, total cloud cover) for the next 48 hours every 3
hours, crops them to Romania and writes one PMTiles per layer and forecast hour: RGBA PNG tiles,
zoom 5–8, coloured with a fixed palette. `weather-index.json` lists the run, the hours and the
file names; it is uploaded last, so it never points at a file that is not there yet.

The grid is about 25 km: this is a general forecast for an area, never a value for a trail.
Data: ECMWF open data, CC BY 4.0 and the ECMWF Terms of Use; attribution is required.
"""

import json
import math
import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from numpy.typing import NDArray
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.enums import Resampling  # type: ignore[import-untyped]
from rasterio.transform import from_origin  # type: ignore[import-untyped]
from rasterio.warp import reproject  # type: ignore[import-untyped]

from montaro_pipelines.common.log import get_logger
from montaro_pipelines.tiles.grib import GribError, GribField, read_message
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
    "LAYERS",
    "WeatherError",
    "WeatherResult",
    "build_weather",
    "find_latest_run",
]

BASE_URL = "https://data.ecmwf.int/forecasts"
MODEL_PATH = "ifs/0p25/oper"
STEPS = tuple(range(0, 49, 3))  # forecast hours after the run
RUN_HOURS = (0, 6, 12, 18)
SEARCH_RUNS = 12  # how many 6-hourly runs back to look for a complete one (3 days)
MIN_ZOOM = 5
MAX_ZOOM = 8
MARGIN_DEG = 1.0  # grid cells around Romania kept for interpolation at the edges
S3_PREFIX = "weather/"
INDEX_NAME = "weather-index.json"
WORK_DIR = "weather"
HTTP_TIMEOUT_S = 60.0
HTTP_RETRIES = 3
FILE_CACHE = "public, max-age=86400, immutable"  # a file name never changes content
INDEX_CACHE = "public, max-age=300"
FILE_RE = re.compile(r"^weather-[a-z]+-(?P<run>\d{10})-(?P<step>\d{3})\.pmtiles$")

ATTRIBUTION = (
    "Based on data and products of the European Centre for Medium-Range Weather Forecasts "
    "(ECMWF), CC BY 4.0; adapted (colour tiles)"
)
ATTRIBUTION_URL = "https://www.ecmwf.int/en/forecasts/datasets/open-data"
LICENSE = "CC-BY-4.0"
SOURCE = "ECMWF IFS open data, 0.25°"

log = get_logger("montaro.tiles.weather")


class WeatherError(Exception):
    exit_code = 1


class NoRunAvailableError(WeatherError):
    exit_code = 2


class SourceDataError(WeatherError):
    exit_code = 3


# A colour stop: value in the layer's unit → RGBA. Values between stops are interpolated; values
# outside take the colour of the nearest end. Below `hidden_below` a pixel is transparent.
Stop = tuple[float, tuple[int, int, int, int]]


@dataclass(frozen=True)
class Layer:
    name: str
    unit: str
    params: tuple[str, ...]  # ECMWF short names needed
    stops: tuple[Stop, ...]
    hidden_below: float | None = None
    first_step: int = 0  # accumulated fields have no value at step 0


LAYERS: dict[str, Layer] = {
    layer.name: layer
    for layer in (
        Layer(
            "temp",
            "°C",
            ("2t",),
            (
                (-30.0, (0x5E, 0x2C, 0xA5, 255)),
                (-20.0, (0x3B, 0x4C, 0xC0, 255)),
                (-10.0, (0x4A, 0x90, 0xE2, 255)),
                (0.0, (0xBD, 0xE4, 0xF5, 255)),
                (5.0, (0xA8, 0xD8, 0x8F, 255)),
                (10.0, (0xF2, 0xE9, 0x4E, 255)),
                (20.0, (0xF5, 0xA6, 0x23, 255)),
                (30.0, (0xE8, 0x45, 0x2C, 255)),
                (40.0, (0x8B, 0x1A, 0x1A, 255)),
            ),
        ),
        Layer(
            "wind",
            "km/h",
            ("10u", "10v"),
            (
                (0.0, (0xE8, 0xF4, 0xF8, 255)),
                (10.0, (0xA8, 0xD8, 0xEA, 255)),
                (20.0, (0x4A, 0xB0, 0xA8, 255)),
                (40.0, (0xF2, 0xE9, 0x4E, 255)),
                (60.0, (0xF5, 0xA6, 0x23, 255)),
                (80.0, (0xE8, 0x45, 0x2C, 255)),
                (100.0, (0xB3, 0x1B, 0x9E, 255)),
            ),
        ),
        Layer(
            "precip",
            "mm",
            ("tp",),
            (
                (0.1, (0xC6, 0xE6, 0xF5, 255)),
                (1.0, (0x6B, 0xB6, 0xE8, 255)),
                (3.0, (0x2F, 0x6F, 0xDE, 255)),
                (10.0, (0x5E, 0x2C, 0xA5, 255)),
                (30.0, (0xB3, 0x1B, 0x9E, 255)),
            ),
            hidden_below=0.1,
            first_step=3,
        ),
        Layer(
            "clouds",
            "%",
            ("tcc",),
            (
                (10.0, (0xC8, 0xCD, 0xD7, 0)),
                (30.0, (0xAA, 0xB2, 0xBE, 120)),
                (70.0, (0x82, 0x8A, 0x96, 200)),
                (100.0, (0x5F, 0x66, 0x73, 235)),
            ),
        ),
    )
}
PARAMS = tuple(sorted({p for layer in LAYERS.values() for p in layer.params}))


@dataclass(frozen=True)
class WeatherResult:
    run: datetime
    index_path: Path
    files: int
    size_bytes: int
    tiles: int
    s3_keys: list[str]
    deleted_keys: list[str]
    skipped: bool = False


# --- ECMWF open data -------------------------------------------------------------------------


def run_id(run: datetime) -> str:
    return run.strftime("%Y%m%d%H")


def field_url(run: datetime, step: int, suffix: str) -> str:
    day, hour = run.strftime("%Y%m%d"), run.strftime("%H")
    return f"{BASE_URL}/{day}/{hour}z/{MODEL_PATH}/{day}{hour}0000-{step}h-oper-fc.{suffix}"


def _get(client: httpx.Client, url: str, headers: dict[str, str] | None = None) -> httpx.Response:
    """GET with a few retries on network errors and 5xx; 4xx is returned to the caller."""
    last: Exception | None = None
    for _ in range(HTTP_RETRIES):
        try:
            response = client.get(url, headers=headers)
        except httpx.HTTPError as exc:
            last = exc
            continue
        if response.status_code < 500:
            return response
        last = httpx.HTTPStatusError(
            f"{response.status_code} {url}", request=response.request, response=response
        )
    raise SourceDataError(f"ECMWF nu răspunde: {last}")


def candidate_runs(now: datetime) -> Iterator[datetime]:
    """Run times from the most recent 6-hourly cycle backwards."""
    start = now.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
    start = start.replace(hour=max(h for h in RUN_HOURS if h <= start.hour))
    for back in range(SEARCH_RUNS):
        yield start - timedelta(hours=6 * back)


def find_latest_run(client: httpx.Client, now: datetime | None = None) -> datetime:
    """The newest run whose last needed step is published (steps are published in order)."""
    for run in candidate_runs(now or datetime.now(UTC)):
        response = _get(client, field_url(run, STEPS[-1], "index"))
        if response.status_code == 200:
            return run
        if response.status_code != 404:
            raise SourceDataError(f"ECMWF a răspuns {response.status_code} pentru {run_id(run)}")
    raise NoRunAvailableError("nicio rulare ECMWF completă în ultimele 3 zile")


def parse_index(text: str) -> dict[str, tuple[int, int]]:
    """Surface fields of one `.index` file: param → (offset, length)."""
    found: dict[str, tuple[int, int]] = {}
    for line in text.splitlines():
        if not line.strip():
            continue
        record = json.loads(line)
        if record.get("levtype") != "sfc" or "levelist" in record:
            continue
        found[record["param"]] = (int(record["_offset"]), int(record["_length"]))
    return found


def fetch_fields(client: httpx.Client, run: datetime, step: int) -> dict[str, GribField]:
    """Every param in PARAMS for one step, each read with its own HTTP range request."""
    response = _get(client, field_url(run, step, "index"))
    if response.status_code != 200:
        raise SourceDataError(f"lipsește indexul ECMWF pentru +{step}h ({response.status_code})")
    index = parse_index(response.text)
    url = field_url(run, step, "grib2")
    fields: dict[str, GribField] = {}
    for param in PARAMS:
        if param not in index:
            raise SourceDataError(f"rularea {run_id(run)} nu are {param} la +{step}h")
        offset, length = index[param]
        part = _get(client, url, headers={"Range": f"bytes={offset}-{offset + length - 1}"})
        if part.status_code != 206 or len(part.content) != length:
            raise SourceDataError(f"citirea pe bucăți a eșuat pentru {param} la +{step}h")
        try:
            fields[param] = read_message(part.content)
        except GribError as exc:
            raise SourceDataError(f"{param} la +{step}h: {exc}") from exc
    return fields


# --- Grid → tiles ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Grid:
    """A lat/lon crop around Romania, ready for `reproject`."""

    values: NDArray[np.float32]
    transform: Any


def crop(field: GribField, values: NDArray[np.float64] | None = None) -> Grid:
    """Cells around BOUNDS (with a margin), as float32 with an EPSG:4326 transform."""
    data = field.values if values is None else values
    west, south, east, north = BOUNDS
    west, south = west - MARGIN_DEG, south - MARGIN_DEG
    east, north = east + MARGIN_DEG, north + MARGIN_DEG
    row0 = max(0, math.floor((field.lat_first - north) / field.d_lat))
    row1 = min(data.shape[0] - 1, math.ceil((field.lat_first - south) / field.d_lat))
    col0 = math.floor(((west - field.lon_first) % 360.0) / field.d_lon)
    cols = math.ceil((east - west) / field.d_lon) + 2
    col_idx = (col0 + np.arange(cols)) % data.shape[1]  # wraps across the grid edge if needed
    block = data[row0 : row1 + 1][:, col_idx].astype(np.float32)
    lon0 = field.lon_first + col0 * field.d_lon
    lon0 = (lon0 + 180.0) % 360.0 - 180.0
    lat0 = field.lat_first - row0 * field.d_lat
    transform = from_origin(
        lon0 - field.d_lon / 2, lat0 + field.d_lat / 2, field.d_lon, field.d_lat
    )
    return Grid(block, transform)


def layer_values(layer: Layer, fields: dict[str, GribField], previous_tp: GribField | None) -> Grid:
    """The layer's quantity in its unit, cropped to Romania."""
    if layer.name == "temp":
        field = fields["2t"]
        return crop(field, field.values - 273.15)
    if layer.name == "wind":
        u, v = fields["10u"], fields["10v"]
        return crop(u, np.hypot(u.values, v.values) * 3.6)
    if layer.name == "precip":
        tp = fields["tp"]  # metres, accumulated since the run started
        before = previous_tp.values if previous_tp is not None else 0.0
        return crop(tp, np.clip(tp.values - before, 0.0, None) * 1000.0)
    if layer.name == "clouds":
        tcc = fields["tcc"]  # 0–1 in IFS open data; 0–100 in some products
        scale = 100.0 if float(np.nanmax(tcc.values)) <= 1.0 + 1e-6 else 1.0
        return crop(tcc, np.clip(tcc.values * scale, 0.0, 100.0))
    raise ValueError(layer.name)


def colorize(layer: Layer, values: NDArray[np.floating[Any]]) -> NDArray[np.uint8]:
    """Values → RGBA uint8 (4, H, W) with the layer's fixed palette; NaN is transparent."""
    xs = np.array([value for value, _ in layer.stops], dtype=np.float64)
    rgba = np.zeros((4, *values.shape), dtype=np.uint8)
    clean = np.nan_to_num(values, nan=xs[0])
    for channel in range(4):
        ys = np.array([color[channel] for _, color in layer.stops], dtype=np.float64)
        rgba[channel] = np.rint(np.interp(clean, xs, ys)).astype(np.uint8)
    hidden = np.isnan(values)
    if layer.hidden_below is not None:
        hidden |= np.nan_to_num(values, nan=-np.inf) < layer.hidden_below
    rgba[3][hidden] = 0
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


def render_tile(grid: Grid, zoom: int, x: int, y: int) -> NDArray[np.float32]:
    size = 2 * MERCATOR_EXTENT / 2**zoom
    pixel = size / TILE_SIZE
    transform = from_origin(-MERCATOR_EXTENT + x * size, MERCATOR_EXTENT - y * size, pixel, pixel)
    out = np.full((TILE_SIZE, TILE_SIZE), np.nan, dtype=np.float32)
    reproject(
        source=grid.values,
        destination=out,
        src_transform=grid.transform,
        src_crs="EPSG:4326",
        dst_transform=transform,
        dst_crs="EPSG:3857",
        resampling=Resampling.bilinear,
        src_nodata=np.nan,
        dst_nodata=np.nan,
    )
    return out


def write_layer_pmtiles(layer: Layer, grid: Grid, path: Path, run: datetime, step: int) -> int:
    """Write one layer and hour as PMTiles (atomically); returns the number of tiles."""
    partial = path.with_name(path.name + ".partial")
    tiles = 0
    try:
        with partial.open("wb") as handle:
            writer = Writer(handle)  # type: ignore[no-untyped-call]
            for zoom, x, y in iter_tiles():
                rgba = colorize(layer, render_tile(grid, zoom, x, y))
                if not rgba[3].any():
                    continue
                writer.write_tile(  # type: ignore[no-untyped-call]
                    zxy_to_tileid(zoom, x, y), png_bytes(rgba)
                )
                tiles += 1
            west, south, east, north = BOUNDS
            valid = run + timedelta(hours=step)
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
                    "name": f"weather-{layer.name}",
                    "format": "png",
                    "attribution": ATTRIBUTION,
                    "description": (
                        f"ECMWF IFS forecast, run {_iso(run)}, valid {_iso(valid)}, "
                        f"{layer.name} in {layer.unit}. General area forecast on a ~25 km grid."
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


def file_name(layer: str, run: datetime, step: int) -> str:
    return f"weather-{layer}-{run_id(run)}-{step:03d}.pmtiles"


def legend(layer: Layer) -> list[dict[str, Any]]:
    return [
        {
            "value": value,
            "color": f"#{red:02X}{green:02X}{blue:02X}",
            "opacity": round(alpha / 255, 3),
        }
        for value, (red, green, blue, alpha) in layer.stops
    ]


def build_index(
    run: datetime, files: dict[int, dict[str, str]], generated: datetime
) -> dict[str, Any]:
    return {
        "version": 1,
        "source": SOURCE,
        "run": _iso(run),
        "run_id": run_id(run),
        "generated_at": _iso(generated),
        "attribution": ATTRIBUTION,
        "attribution_url": ATTRIBUTION_URL,
        "license": LICENSE,
        "grid_km": 25,
        "layers": {
            name: {
                "unit": layer.unit,
                "hidden_below": layer.hidden_below,
                "legend": legend(layer),
                **({"period_hours": 3} if name == "precip" else {}),
            }
            for name, layer in LAYERS.items()
        },
        "hours": [
            {
                "step": step,
                "valid_time": _iso(run + timedelta(hours=step)),
                "files": files[step],
            }
            for step in sorted(files)
        ],
    }


def runs_to_delete(names: list[str], current: str) -> set[str]:
    """Run ids older than the previous run: the current and the previous one are kept."""
    runs = {m["run"] for name in names if (m := FILE_RE.match(name.rsplit("/", 1)[-1]))}
    older = sorted(run for run in runs if run < current)
    return set(older[:-1])  # never a newer run, even if this one is older than what is there


def cleanup_local(work: Path, current: str) -> list[str]:
    names = [p.name for p in work.glob("weather-*.pmtiles")]
    stale = runs_to_delete(names, current)
    removed: list[str] = []
    for name in names:
        match = FILE_RE.match(name)
        if match and match["run"] in stale:
            (work / name).unlink(missing_ok=True)
            removed.append(name)
    return removed


def upload(
    s3_client: Any, bucket: str, key: str, path: Path, content_type: str, cache: str
) -> None:
    s3_client.upload_file(
        str(path),
        bucket,
        key,
        ExtraArgs={
            "ContentType": content_type,
            "CacheControl": cache,
            "Metadata": {"attribution": "ECMWF open data, CC BY 4.0"},
        },
    )


def list_remote(s3_client: Any, bucket: str) -> list[str]:
    keys: list[str] = []
    paginator = s3_client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Prefix=S3_PREFIX):
        keys.extend(obj["Key"] for obj in page.get("Contents", []))
    return keys


def cleanup_remote(s3_client: Any, bucket: str, current: str) -> list[str]:
    keys = list_remote(s3_client, bucket)
    stale = runs_to_delete(keys, current)
    doomed = [
        key
        for key in keys
        if (m := FILE_RE.match(key.rsplit("/", 1)[-1])) and m["run"] in stale
    ]
    for start in range(0, len(doomed), 1000):
        chunk = doomed[start : start + 1000]
        s3_client.delete_objects(
            Bucket=bucket, Delete={"Objects": [{"Key": key} for key in chunk], "Quiet": True}
        )
    return doomed


def published_run(s3_client: Any | None, bucket: str, work: Path) -> str | None:
    """The run id of the index already published (in S3 if configured, else on disk)."""
    try:
        if s3_client is not None:
            body = s3_client.get_object(Bucket=bucket, Key=S3_PREFIX + INDEX_NAME)["Body"].read()
            data = json.loads(body)
        else:
            data = json.loads((work / INDEX_NAME).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001 - a missing or broken index just means "not published"
        return None
    value = data.get("run_id") if isinstance(data, dict) else None
    return value if isinstance(value, str) else None


# --- Pipeline --------------------------------------------------------------------------------


def build_weather(
    data_dir: Path,
    *,
    s3_client: Any | None = None,
    bucket: str | None = None,
    force: bool = False,
    now: datetime | None = None,
    http: httpx.Client | None = None,
    progress: Callable[[str], None] | None = None,
) -> WeatherResult:
    """Fetch the latest complete ECMWF run, render every layer and hour, publish the index."""
    bucket = bucket or DEFAULT_TILES_BUCKET
    work = data_dir / "tiles" / WORK_DIR
    work.mkdir(parents=True, exist_ok=True)
    client = http or httpx.Client(
        timeout=HTTP_TIMEOUT_S,
        follow_redirects=True,
        headers={"User-Agent": "montaro-pipelines (weather tiles)"},
    )
    try:
        run = find_latest_run(client, now)
        current = run_id(run)
        if not force and published_run(s3_client, bucket, work) == current:
            log.info("weather_up_to_date", run=current)
            return WeatherResult(run, work / INDEX_NAME, 0, 0, 0, [], [], skipped=True)

        files: dict[int, dict[str, str]] = {}
        tiles = 0
        previous_tp: GribField | None = None
        for step in STEPS:
            if progress:
                progress(f"+{step}h")
            fields = fetch_fields(client, run, step)
            files[step] = {}
            for layer in LAYERS.values():
                if step < layer.first_step:
                    continue
                grid = layer_values(layer, fields, previous_tp)
                name = file_name(layer.name, run, step)
                tiles += write_layer_pmtiles(layer, grid, work / name, run, step)
                files[step][layer.name] = name
            previous_tp = fields["tp"]
    finally:
        if http is None:
            client.close()

    index = build_index(run, files, datetime.now(UTC))
    index_path = work / INDEX_NAME
    partial = index_path.with_name(INDEX_NAME + ".partial")
    partial.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    partial.replace(index_path)

    names = [name for hour in files.values() for name in hour.values()]
    keys: list[str] = []
    deleted: list[str] = []
    if s3_client is not None:
        for name in names:
            key = S3_PREFIX + name
            upload(s3_client, bucket, key, work / name, "application/octet-stream", FILE_CACHE)
            keys.append(key)
        # The index goes last, so it only ever lists files that are already uploaded.
        upload(
            s3_client, bucket, S3_PREFIX + INDEX_NAME, index_path, "application/json", INDEX_CACHE
        )
        keys.append(S3_PREFIX + INDEX_NAME)
        deleted = cleanup_remote(s3_client, bucket, current)
    cleanup_local(work, current)

    return WeatherResult(
        run=run,
        index_path=index_path,
        files=len(names),
        size_bytes=sum((work / name).stat().st_size for name in names),
        tiles=tiles,
        s3_keys=keys,
        deleted_keys=deleted,
    )
