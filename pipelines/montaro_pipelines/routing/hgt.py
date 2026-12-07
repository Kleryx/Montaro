"""Export a DEM mosaic as 1 arc-second HGT tiles for GraphHopper's `SkadiProvider`.

Verified against GraphHopper 11.0 (`SkadiProvider` and `AbstractSRTMElevationProvider`):
- the provider looks for `<cache_dir>/<N|S>dd<E|W>ddd.hgt.gz` (for example `N45E025.hgt.gz`),
  directly in `graph.elevation.cache_dir`, not in the `N45/` sub-folders of the Skadi mirror;
- the file is gzip over big-endian int16 samples, row-major from the north edge, 3601 x 3601
  samples: the samples sit on whole degrees, so the first and the last row (and column) are shared
  with the neighbouring tiles;
- values below -1000 or above 12000 are read as "no data".
"""

import gzip
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio  # type: ignore[import-untyped]
from rasterio.enums import Resampling  # type: ignore[import-untyped]
from rasterio.windows import from_bounds  # type: ignore[import-untyped]

HGT_SIZE = 3601
HGT_NODATA = -32768
MIN_VALID_M = -1000
MAX_VALID_M = 12000
SAMPLE_STEP_DEG = 1.0 / (HGT_SIZE - 1)


class HgtError(ValueError):
    pass


@dataclass(frozen=True)
class HgtResult:
    paths: list[Path]
    voids: int  # tiles without any valid sample


def tile_name(lat: int, lon: int) -> str:
    """`N45E025.hgt.gz`: the south-west corner of the degree cell, as SkadiProvider names it."""
    return (
        f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}.hgt.gz"
    )


def cells_of(bounds: tuple[float, float, float, float]) -> list[tuple[int, int]]:
    """(lat, lon) of every whole-degree cell the bounds touch, south to north, west to east."""
    left, bottom, right, top = bounds
    eps = 1e-9
    lat_range = range(math.floor(bottom + eps), math.ceil(top - eps))
    lon_range = range(math.floor(left + eps), math.ceil(right - eps))
    return [(lat, lon) for lat in lat_range for lon in lon_range]


def read_cell(src: "rasterio.DatasetReader", lat: int, lon: int) -> np.ndarray:
    """3601 x 3601 int16 samples of the cell, bilinear from the DEM; no data becomes -32768."""
    half = SAMPLE_STEP_DEG / 2
    window = from_bounds(
        lon - half, lat - half, lon + 1 + half, lat + 1 + half, transform=src.transform
    )
    nodata = src.nodata
    data = src.read(
        1,
        window=window,
        out_shape=(HGT_SIZE, HGT_SIZE),
        resampling=Resampling.bilinear,
        boundless=True,
        fill_value=nodata if nodata is not None else HGT_NODATA,
        out_dtype="float32",
    )
    invalid = ~np.isfinite(data) | (data < MIN_VALID_M) | (data > MAX_VALID_M)
    if nodata is not None:
        invalid |= data == nodata
    samples = np.rint(np.where(invalid, HGT_NODATA, data)).astype(">i2")
    return np.asarray(samples)


def write_hgt(path: Path, samples: np.ndarray) -> None:
    if samples.shape != (HGT_SIZE, HGT_SIZE):
        raise HgtError(f"{path.name}: {samples.shape}, nu {HGT_SIZE} x {HGT_SIZE}")
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    with partial.open("wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
        gz.write(samples.astype(">i2").tobytes())
    partial.replace(path)


def export_hgt(dem: Path, dest: Path) -> HgtResult:
    """One HGT tile per whole-degree cell of `dem` (a VRT or GeoTIFF in EPSG:4326)."""
    if not dem.exists():
        raise HgtError(f"{dem} nu există: rulează `dem download`")
    try:
        src = rasterio.open(dem)
    except rasterio.errors.RasterioIOError as exc:
        raise HgtError(f"{dem} nu se poate citi: {exc}") from exc
    with src:
        if src.crs is None or src.crs.to_epsg() != 4326:
            raise HgtError(f"{dem}: DEM-ul trebuie să fie în EPSG:4326")
        paths: list[Path] = []
        voids = 0
        for lat, lon in cells_of(tuple(src.bounds)):
            samples = read_cell(src, lat, lon)
            if bool((samples == HGT_NODATA).all()):
                voids += 1
            path = dest / tile_name(lat, lon)
            write_hgt(path, samples)
            paths.append(path)
    if not paths:
        raise HgtError(f"{dem}: nicio celulă de export")
    return HgtResult(paths, voids)
