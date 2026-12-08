"""Turns the raw points of a recorded activity into its figures. Pure functions, no database.

Points are `(lon, lat, ele_or_None, t_unix_ms, accuracy_m_or_None)`.

1. Cleaning: points whose accuracy is above 30 m go, the rest is sorted by time and points with
   a repeated time are dropped (the first one stays).
2. Distance: sum of the geodesic (WGS 84) distances between consecutive points.
3. Moving time: the segments whose speed is between 0.5 and 15 m/s (30 m/s for bicycle and mtb).
4. Elevation: from the DEM on samples every 20 m, smoothed, with a 3 m hysteresis; when no DEM
   covers the whole track, from the smoothed GPS elevations (window 9) with a 5 m hysteresis.
   Without any elevation the figures are `None` (unknown), never 0.
5. Splits: one per full kilometre, with the elapsed time and the ascent inside it.
6. Geometry: the track simplified to 5 m (Douglas-Peucker in a local metric projection).
"""

import math
import zlib
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from montaro_geo.elevation import (  # type: ignore[import-untyped,unused-ignore]
    ascent_descent,
    min_max,
    smooth,
)
from numpy.typing import NDArray
from pyproj import Geod, Transformer
from shapely.geometry import LineString

from montaro_api.core.errors import AppError

RawPoint = tuple[float, float, float | None, int, float | None]

MAX_ACCURACY_M = 30.0
MIN_SPEED_MS = 0.5
MAX_SPEED_MS = 15.0
MAX_SPEED_FAST_MS = 30.0
FAST_TYPES = ("bicycle", "mtb")
SAMPLE_STEP_M = 20.0
DEM_WINDOW = 5
DEM_HYSTERESIS_M = 3.0
GPS_WINDOW = 9
GPS_HYSTERESIS_M = 5.0
SIMPLIFY_TOLERANCE_M = 5.0
SPLIT_M = 1000.0
TOLERANCE_M = 0.01  # a track of 2000.0 m summed as 1999.9999 m still has two kilometres
COORDINATE_DECIMALS = 6

_GEOD = Geod(ellps="WGS84")
_POINT_DTYPE = np.dtype(
    [("lon", "<f8"), ("lat", "<f8"), ("ele", "<f8"), ("t", "<i8"), ("acc", "<f8")]
)


def too_few_points() -> AppError:
    return AppError(
        "too_few_points",
        422,
        "The track needs at least two usable points at different places.",
    )


# --- raw points, stored compressed ------------------------------------------------------------


def pack_points(points: Sequence[RawPoint]) -> bytes:
    """The raw points as sent (missing elevation or accuracy as NaN), zlib-compressed."""
    array = np.empty(len(points), dtype=_POINT_DTYPE)
    for i, (lon, lat, ele, t, acc) in enumerate(points):
        array[i] = (lon, lat, math.nan if ele is None else ele, t, math.nan if acc is None else acc)
    return zlib.compress(array.tobytes(), 6)


def unpack_points(data: bytes) -> list[RawPoint]:
    array = np.frombuffer(zlib.decompress(data), dtype=_POINT_DTYPE)
    return [
        (
            float(p["lon"]),
            float(p["lat"]),
            None if math.isnan(p["ele"]) else float(p["ele"]),
            int(p["t"]),
            None if math.isnan(p["acc"]) else float(p["acc"]),
        )
        for p in array
    ]


# --- cleaning and basic figures ---------------------------------------------------------------


@dataclass(frozen=True)
class CleanTrack:
    lon: NDArray[np.float64]
    lat: NDArray[np.float64]
    ele: NDArray[np.float64]  # NaN where the GPS gave no elevation
    t_ms: NDArray[np.int64]
    segment_m: NDArray[np.float64]  # geodesic length of each segment
    cumulative_m: NDArray[np.float64]  # distance from the start at each point

    @property
    def distance_m(self) -> float:
        return float(self.cumulative_m[-1])


def clean(points: Sequence[RawPoint]) -> CleanTrack:
    """Drops points with accuracy above 30 m, sorts by time and drops repeated times.
    `too_few_points` when fewer than two points are left or they are all at the same place."""
    kept = [p for p in points if p[4] is None or p[4] <= MAX_ACCURACY_M]
    kept.sort(key=lambda p: p[3])  # stable: of equal times the first sent stays first
    unique: list[RawPoint] = []
    for p in kept:
        if not unique or p[3] != unique[-1][3]:
            unique.append(p)
    if len(unique) < 2:
        raise too_few_points()
    lon = np.array([p[0] for p in unique], dtype=np.float64)
    lat = np.array([p[1] for p in unique], dtype=np.float64)
    ele = np.array([math.nan if p[2] is None else p[2] for p in unique], dtype=np.float64)
    t_ms = np.array([p[3] for p in unique], dtype=np.int64)
    segment = np.asarray(_GEOD.inv(lon[:-1], lat[:-1], lon[1:], lat[1:])[2], dtype=np.float64)
    cumulative = np.concatenate([[0.0], np.cumsum(segment)])
    if cumulative[-1] <= 0:
        raise too_few_points()
    return CleanTrack(lon, lat, ele, t_ms, segment, cumulative)


def moving_time_s(track: CleanTrack, activity_type: str) -> float:
    """Seconds of the segments with a speed between 0.5 m/s and the limit of the type."""
    limit = MAX_SPEED_FAST_MS if activity_type in FAST_TYPES else MAX_SPEED_MS
    dt = np.diff(track.t_ms) / 1000.0
    speed = track.segment_m / dt
    return float(dt[(speed >= MIN_SPEED_MS) & (speed <= limit)].sum())


def moving_time_of_points(points: Sequence[RawPoint], activity_type: str) -> float:
    return moving_time_s(clean(points), activity_type)


# --- elevation --------------------------------------------------------------------------------


@dataclass(frozen=True)
class ElevationResult:
    source: str  # "dem" or "gps"
    distances_m: list[float]  # the profile grid, every 20 m
    elevations_m: list[float | None]
    positions: list[tuple[float, float]]  # (lon, lat) of each grid point, for privacy zones
    ascent_m: float | None
    descent_m: float | None
    min_ele_m: float | None
    max_ele_m: float | None


def _grid(track: CleanTrack) -> NDArray[np.float64]:
    total = track.distance_m
    grid = np.arange(int(total // SAMPLE_STEP_M) + 1, dtype=np.float64) * SAMPLE_STEP_M
    if total - grid[-1] > 1e-6:
        grid = np.append(grid, total)
    return grid


def _from_dem(
    lon_g: NDArray[np.float64],
    lat_g: NDArray[np.float64],
    dem_path: str,
) -> list[float | None] | None:
    # Imported here: rasterio (GDAL) is loaded only when a computation runs.
    from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]  # noqa: PLC0415

    with DemSampler(Path(dem_path)) as sampler:
        values = sampler.sample_many(np.column_stack([lon_g, lat_g]))
    if np.isnan(values).any():
        return None  # the DEM does not cover the whole track: not mixed with GPS values
    smoothed: list[float | None] = smooth([float(v) for v in values], DEM_WINDOW)
    return smoothed


def _from_gps(
    track: CleanTrack, grid: NDArray[np.float64]
) -> tuple[list[float | None], list[float | None]]:
    """The smoothed GPS elevation of each point (unknown where the point had none) and the same
    values on the profile grid (never extrapolated beyond the first and last known point)."""
    raw = [None if math.isnan(v) else float(v) for v in track.ele]
    smoothed = [
        s if r is not None else None for s, r in zip(smooth(raw, GPS_WINDOW), raw, strict=True)
    ]
    known = [i for i, s in enumerate(smoothed) if s is not None]
    if not known:
        return smoothed, [None] * len(grid)
    ys = np.array([smoothed[i] for i in known], dtype=np.float64)
    out = np.interp(grid, track.cumulative_m[known], ys, left=math.nan, right=math.nan)
    return smoothed, [None if math.isnan(v) else float(v) for v in out]


def elevation(track: CleanTrack, dem_path: str | None) -> ElevationResult:
    grid = _grid(track)
    lon_g = np.interp(grid, track.cumulative_m, track.lon)
    lat_g = np.interp(grid, track.cumulative_m, track.lat)
    values: list[float | None] | None = None
    if dem_path:
        try:
            values = _from_dem(lon_g, lat_g, dem_path)
        except OSError:  # rasterio's I/O errors: the DEM cannot be read, the GPS is used
            values = None
    if values is not None:
        source, hysteresis = "dem", DEM_HYSTERESIS_M
        ascent, descent = ascent_descent(values, hysteresis)
        low, high = min_max(values)
        profile_values = values
    else:
        source = "gps"
        smoothed, profile_values = _from_gps(track, grid)
        ascent, descent = ascent_descent(smoothed, GPS_HYSTERESIS_M)
        low, high = min_max(smoothed)
    return ElevationResult(
        source=source,
        distances_m=[round(float(d), 1) for d in grid],
        elevations_m=[None if v is None else round(v, 1) for v in profile_values],
        positions=[
            (round(float(a), 6), round(float(b), 6)) for a, b in zip(lon_g, lat_g, strict=True)
        ],
        ascent_m=None if ascent is None else round(ascent, 1),
        descent_m=None if descent is None else round(descent, 1),
        min_ele_m=None if low is None else round(low, 1),
        max_ele_m=None if high is None else round(high, 1),
    )


# --- splits and geometry ----------------------------------------------------------------------


def splits(track: CleanTrack, profile: ElevationResult) -> list[dict[str, Any]]:
    """One entry per full kilometre: the elapsed time between the two marks and the ascent in
    that kilometre (`None` when its elevations are unknown). A last partial kilometre has none."""
    t_s = (track.t_ms - track.t_ms[0]) / 1000.0
    per_km = int(SPLIT_M // SAMPLE_STEP_M)
    result = []
    for km in range(1, int((track.distance_m + TOLERANCE_M) // SPLIT_M) + 1):
        start = float(np.interp((km - 1) * SPLIT_M, track.cumulative_m, t_s))
        end = float(np.interp(km * SPLIT_M, track.cumulative_m, t_s))
        window = profile.elevations_m[(km - 1) * per_km : km * per_km + 1]
        ascent, _ = ascent_descent(
            window, DEM_HYSTERESIS_M if profile.source == "dem" else GPS_HYSTERESIS_M
        )
        result.append(
            {
                "km": km,
                "duration_s": round(end - start),
                "ascent_m": None if ascent is None else round(ascent, 1),
            }
        )
    return result


def simplified_geometry(track: CleanTrack) -> dict[str, Any]:
    """The track as a GeoJSON LineString with a 5 m tolerance. A local azimuthal-equidistant
    projection (metres) around the first point makes the tolerance metric anywhere."""
    lon0, lat0 = float(track.lon[0]), float(track.lat[0])
    forward = Transformer.from_crs(
        "EPSG:4326",
        f"+proj=aeqd +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m",
        always_xy=True,
    )
    inverse = Transformer.from_crs(forward.target_crs, "EPSG:4326", always_xy=True)
    x, y = forward.transform(track.lon, track.lat)
    line = LineString(np.column_stack([x, y])).simplify(SIMPLIFY_TOLERANCE_M)
    xs, ys = np.asarray(line.xy[0]), np.asarray(line.xy[1])
    lons, lats = inverse.transform(xs, ys)
    coordinates: list[list[float]] = []
    for lon, lat in zip(lons, lats, strict=True):
        point = [round(float(lon), COORDINATE_DECIMALS), round(float(lat), COORDINATE_DECIMALS)]
        if not coordinates or coordinates[-1] != point:
            coordinates.append(point)
    if len(coordinates) < 2:
        raise too_few_points()
    return {"type": "LineString", "coordinates": coordinates}


# --- everything -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Processed:
    distance_m: float
    moving_time_s: int
    elapsed_time_s: int
    ascent_m: float | None
    descent_m: float | None
    min_ele_m: float | None
    max_ele_m: float | None
    elevation_source: str
    geometry: dict[str, Any]
    profile: dict[str, Any]
    splits: list[dict[str, Any]]


def process(points: Sequence[RawPoint], activity_type: str, dem_path: str | None) -> Processed:
    track = clean(points)
    result = elevation(track, dem_path)
    return Processed(
        distance_m=round(track.distance_m, 1),
        moving_time_s=round(moving_time_s(track, activity_type)),
        elapsed_time_s=round(int(track.t_ms[-1] - track.t_ms[0]) / 1000),
        ascent_m=result.ascent_m,
        descent_m=result.descent_m,
        min_ele_m=result.min_ele_m,
        max_ele_m=result.max_ele_m,
        elevation_source=result.source,
        geometry=simplified_geometry(track),
        profile={
            "distances_m": result.distances_m,
            "elevations_m": result.elevations_m,
            "positions": [list(p) for p in result.positions],
        },
        splits=splits(track, result),
    )
