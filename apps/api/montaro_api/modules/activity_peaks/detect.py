"""Which named peaks a track passes within 50 m of, and when (the time of the nearest point).

The distance is to the track's segments, not only to its points, so a sparse recording that walks
over a summit between two fixes still counts. Distances are computed in a local equirectangular
projection around each peak, accurate to well under a metre at 50 m.
"""

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

RADIUS_M = 50.0
_M_PER_DEG_LAT = 111_320.0


@dataclass(frozen=True)
class Hit:
    index: int  # the nearest track point
    distance_m: float


def nearest(lon: NDArray[np.float64], lat: NDArray[np.float64], peak: tuple[float, float]) -> Hit:
    """The distance from the peak to the polyline and the track point nearest to the peak."""
    plon, plat = peak
    kx = _M_PER_DEG_LAT * math.cos(math.radians(plat))
    x = (lon - plon) * kx
    y = (lat - plat) * _M_PER_DEG_LAT
    point_d = np.hypot(x, y)
    index = int(np.argmin(point_d))
    best = float(point_d[index])
    if len(x) >= 2:
        x0, y0, dx, dy = x[:-1], y[:-1], np.diff(x), np.diff(y)
        length2 = dx * dx + dy * dy
        with np.errstate(invalid="ignore", divide="ignore"):
            t = np.clip(np.where(length2 > 0, -(x0 * dx + y0 * dy) / length2, 0.0), 0.0, 1.0)
        seg_d = np.hypot(x0 + t * dx, y0 + t * dy)
        best = min(best, float(seg_d.min()))
    return Hit(index=index, distance_m=best)


def bbox(lon: NDArray[np.float64], lat: NDArray[np.float64]) -> list[list[float]]:
    """The track's box grown by a little more than the radius, as a GeoJSON polygon ring."""
    pad_lat = (RADIUS_M + 10) / _M_PER_DEG_LAT
    mid = math.radians(float(lat.mean()))
    pad_lon = (RADIUS_M + 10) / (_M_PER_DEG_LAT * max(math.cos(mid), 0.1))
    w, e = float(lon.min()) - pad_lon, float(lon.max()) + pad_lon
    s, n = float(lat.min()) - pad_lat, float(lat.max()) + pad_lat
    return [[w, s], [e, s], [e, n], [w, n], [w, s]]
