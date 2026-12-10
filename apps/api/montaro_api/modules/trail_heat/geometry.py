"""Pure geometry of the layer: no database, no user ids.

Everything is computed in a local equirectangular projection in metres (as `activity_matching`).
"""

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray
from shapely.geometry import LineString, MultiLineString
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring, unary_union

from montaro_api.modules.activity_matching.match import Projection

# The first and the last metres of every activity are never used (they can be a home).
TRIM_M = 500.0
# What remains of an activity after trimming must be at least this long to count at all.
MIN_REMAINING_M = 200.0
# A trail is cut in segments of about this length (equal pieces of 250 to 500 m).
SEGMENT_M = 500.0
# A track passes along a segment when it lies within this distance of the same share of it as the
# trail matching uses (same distance and same coverage as `activity_matching.match`).
NEAR_M = 30.0
MIN_SEGMENT_COVERAGE = 0.8
SIMPLIFY_M = 2.0
_EARTH_RADIUS_M = 6_371_008.8


def to_lonlat(proj: Projection, x: float, y: float) -> list[float]:
    return [round(x / proj.kx + proj.lon0, 6), round(y / 111_320.0 + proj.lat0, 6)]


def trail_segments(proj: Projection, geometry: dict[str, object]) -> list[LineString]:
    """The trail cut in segments of at most `SEGMENT_M`, in projected metres."""
    raw = geometry.get("coordinates") or []
    parts: list[Sequence[Sequence[float]]] = [raw] if geometry.get("type") == "LineString" else raw  # type: ignore[assignment,list-item]
    segments: list[LineString] = []
    for part in parts:
        if len(part) < 2:
            continue
        x, y = proj.xy([c[0] for c in part], [c[1] for c in part])
        line = LineString(list(zip(x.tolist(), y.tolist(), strict=True)))
        if line.length <= 0:
            continue
        count = max(1, math.ceil(line.length / SEGMENT_M))
        step = line.length / count
        for i in range(count):
            piece = substring(line, i * step, (i + 1) * step)
            if isinstance(piece, LineString) and piece.length > 0:
                segments.append(piece)
    return segments


def _haversine_m(
    lon: NDArray[np.float64], lat: NDArray[np.float64], lon0: float, lat0: float
) -> NDArray[np.float64]:
    phi1, phi2 = np.radians(lat), math.radians(lat0)
    a = (
        np.sin((phi2 - phi1) / 2) ** 2
        + np.cos(phi1) * math.cos(phi2) * np.sin(np.radians(lon0 - lon) / 2) ** 2
    )
    return np.asarray(2 * _EARTH_RADIUS_M * np.arcsin(np.minimum(1.0, np.sqrt(a))))


def usable_runs(
    proj: Projection,
    lon: NDArray[np.float64],
    lat: NDArray[np.float64],
    zones: Sequence[tuple[float, float, float]],
) -> BaseGeometry | None:
    """What of one activity may count: without its first and last `TRIM_M` and the privacy zones.

    `zones` are `(lon, lat, radius_m)` of the owner. Returns the area within `NEAR_M` of the
    remaining runs, or `None` when nothing is left.
    """
    if len(lon) < 2:
        return None
    x, y = proj.xy(lon, lat)
    steps = np.hypot(np.diff(x), np.diff(y))
    cum = np.concatenate([[0.0], np.cumsum(steps)])
    total = float(cum[-1])
    if total < 2 * TRIM_M + MIN_REMAINING_M:
        return None
    keep = (cum >= TRIM_M) & (cum <= total - TRIM_M)
    for zlon, zlat, radius in zones:
        keep &= _haversine_m(lon, lat, zlon, zlat) > radius
    runs: list[list[tuple[float, float]]] = []
    current: list[tuple[float, float]] = []
    for ok, px, py in zip(keep.tolist(), x.tolist(), y.tolist(), strict=True):
        if ok:
            current.append((px, py))
            continue
        if len(current) >= 2:
            runs.append(current)
        current = []
    if len(current) >= 2:
        runs.append(current)
    lines = [
        simple
        for run in runs
        if (simple := LineString(run).simplify(SIMPLIFY_M, preserve_topology=False)).length > 0
    ]
    if not lines:
        return None
    return unary_union(MultiLineString(lines) if len(lines) > 1 else lines[0]).buffer(NEAR_M)


def passes_along(area: BaseGeometry, segment: LineString) -> bool:
    """Whether the usable part of an activity follows (most of) the segment."""
    return bool(area.intersection(segment).length >= MIN_SEGMENT_COVERAGE * segment.length)
