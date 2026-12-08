"""Does a track follow a trail? Pure geometry, no database.

SQL/PostGIS -> Shapely: the `ST_DWithin`/`ST_Length(ST_Intersection(..., ST_Buffer(...)))` of the
issue are computed in a local equirectangular projection (metres) around the track's centre,
accurate to well under a metre at the 30 m scale. The track is simplified to 2 m first so the
buffer stays cheap on long recordings.

* coverage    = share of the trail's length lying within 30 m of the track;
* track_share = share of the track's length lying within 30 m of the trail.

A trail matches when coverage >= 0.8 and track_share >= 0.5.
"""

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray
from shapely.geometry import LineString, MultiLineString
from shapely.geometry.base import BaseGeometry

DISTANCE_M = 30.0
MIN_COVERAGE = 0.8
MIN_TRACK_SHARE = 0.5
SIMPLIFY_M = 2.0
_M_PER_DEG_LAT = 111_320.0


@dataclass(frozen=True)
class Projection:
    lon0: float
    lat0: float

    @property
    def kx(self) -> float:
        return _M_PER_DEG_LAT * math.cos(math.radians(self.lat0))

    def xy(self, lon: Any, lat: Any) -> tuple[Any, Any]:
        return (np.asarray(lon) - self.lon0) * self.kx, (np.asarray(lat) - self.lat0) * _M_PER_DEG_LAT


@dataclass(frozen=True)
class Score:
    coverage: float
    track_share: float

    @property
    def matches(self) -> bool:
        return self.coverage >= MIN_COVERAGE and self.track_share >= MIN_TRACK_SHARE


def projection_of(lon: NDArray[np.float64], lat: NDArray[np.float64]) -> Projection:
    return Projection(float((lon.min() + lon.max()) / 2), float((lat.min() + lat.max()) / 2))


def track_line(proj: Projection, lon: NDArray[np.float64], lat: NDArray[np.float64]) -> LineString | None:
    """The projected, simplified track; `None` when it has no length (a point, a still recording)."""
    x, y = proj.xy(lon, lat)
    coords = [c for i, c in enumerate(zip(x.tolist(), y.tolist(), strict=True)) if i == 0 or c != (x[i - 1], y[i - 1])]
    if len(coords) < 2:
        return None
    line = LineString(coords).simplify(SIMPLIFY_M, preserve_topology=False)
    return line if isinstance(line, LineString) and line.length > 0 else None


def trail_line(proj: Projection, geometry: dict[str, Any]) -> BaseGeometry | None:
    """The projected trail (GeoJSON LineString or MultiLineString); `None` when it has no length."""
    parts = geometry.get("coordinates") or []
    if geometry.get("type") == "LineString":
        parts = [parts]
    lines = []
    for part in parts:
        if len(part) < 2:
            continue
        x, y = proj.xy([c[0] for c in part], [c[1] for c in part])
        lines.append(list(zip(x.tolist(), y.tolist(), strict=True)))
    if not lines:
        return None
    geom: BaseGeometry = MultiLineString(lines)
    return geom if geom.length > 0 else None


def score(track: LineString, trail: BaseGeometry) -> Score:
    near_track = track.buffer(DISTANCE_M)
    near_trail = trail.buffer(DISTANCE_M)
    coverage = trail.intersection(near_track).length / trail.length
    track_share = track.intersection(near_trail).length / track.length
    return Score(min(coverage, 1.0), min(track_share, 1.0))

