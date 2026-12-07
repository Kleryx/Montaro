"""Elevation profiles: geodesic resampling, smoothing, ascent/descent and steepest sections.

Elevations may contain None where the elevation model has no value; such points are skipped,
never replaced with 0.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass

Coord = tuple[float, float]  # (lon, lat), as in GeoJSON

# WGS84 ellipsoid
_A = 6378137.0
_F = 1 / 298.257223563
_B = _A * (1 - _F)


def geodesic_distance_m(a: Coord, b: Coord) -> float:
    """Distance on the WGS84 ellipsoid (Vincenty's inverse formula), in metres."""
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    if a == b:
        return 0.0
    u1 = math.atan((1 - _F) * math.tan(lat1))
    u2 = math.atan((1 - _F) * math.tan(lat2))
    sin_u1, cos_u1, sin_u2, cos_u2 = math.sin(u1), math.cos(u1), math.sin(u2), math.cos(u2)
    lam = lon2 - lon1
    for _ in range(200):
        sin_lam, cos_lam = math.sin(lam), math.cos(lam)
        sin_sigma = math.hypot(cos_u2 * sin_lam, cos_u1 * sin_u2 - sin_u1 * cos_u2 * cos_lam)
        if sin_sigma == 0:
            return 0.0
        cos_sigma = sin_u1 * sin_u2 + cos_u1 * cos_u2 * cos_lam
        sigma = math.atan2(sin_sigma, cos_sigma)
        sin_alpha = cos_u1 * cos_u2 * sin_lam / sin_sigma
        cos2_alpha = 1 - sin_alpha**2
        cos_2sm = cos_sigma - 2 * sin_u1 * sin_u2 / cos2_alpha if cos2_alpha else 0.0
        c = _F / 16 * cos2_alpha * (4 + _F * (4 - 3 * cos2_alpha))
        previous = lam
        lam = (lon2 - lon1) + (1 - c) * _F * sin_alpha * (
            sigma + c * sin_sigma * (cos_2sm + c * cos_sigma * (-1 + 2 * cos_2sm**2))
        )
        if abs(lam - previous) < 1e-12:
            break
    u_sq = cos2_alpha * (_A**2 - _B**2) / _B**2
    big_a = 1 + u_sq / 16384 * (4096 + u_sq * (-768 + u_sq * (320 - 175 * u_sq)))
    big_b = u_sq / 1024 * (256 + u_sq * (-128 + u_sq * (74 - 47 * u_sq)))
    delta_sigma = (
        big_b
        * sin_sigma
        * (
            cos_2sm
            + big_b
            / 4
            * (
                cos_sigma * (-1 + 2 * cos_2sm**2)
                - big_b / 6 * cos_2sm * (-3 + 4 * sin_sigma**2) * (-3 + 4 * cos_2sm**2)
            )
        )
    )
    return _B * big_a * (sigma - delta_sigma)


def resample_line(
    coords: Sequence[Coord], interval_m: float = 20
) -> tuple[list[float], list[Coord]]:
    """Points every `interval_m` metres along the line (first and last point included), with the
    cumulative distance of each."""
    if not coords:
        return [], []
    if len(coords) == 1:
        return [0.0], [coords[0]]
    distances: list[float] = [0.0]
    points: list[Coord] = [coords[0]]
    travelled = 0.0
    next_mark = interval_m
    for start, end in zip(coords, coords[1:], strict=False):
        segment = geodesic_distance_m(start, end)
        while segment > 0 and next_mark <= travelled + segment:
            t = (next_mark - travelled) / segment
            points.append((start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t))
            distances.append(next_mark)
            next_mark += interval_m
        travelled += segment
    if travelled - distances[-1] > 1e-6:
        points.append(coords[-1])
        distances.append(travelled)
    return distances, points


def smooth(values: Sequence[float | None], window: int = 5) -> list[float | None]:
    """Centred moving average; None where more than half of the window is missing."""
    half = window // 2
    out: list[float | None] = []
    for i in range(len(values)):
        span = values[max(0, i - half) : i + half + 1]
        known = [v for v in span if v is not None]
        missing = len(span) - len(known)
        out.append(None if not known or missing > len(span) / 2 else sum(known) / len(known))
    return out


def ascent_descent(
    values: Sequence[float | None], threshold_m: float = 3.0
) -> tuple[float | None, float | None]:
    """Total ascent and descent with hysteresis: a change counts only once it exceeds the
    threshold relative to the last counted point. None when there are no values."""
    known = [v for v in values if v is not None]
    if not known:
        return None, None
    ascent = descent = 0.0
    reference = known[0]
    for value in known[1:]:
        diff = value - reference
        if diff >= threshold_m:
            ascent += diff
            reference = value
        elif diff <= -threshold_m:
            descent -= diff
            reference = value
    return ascent, descent


def min_max(values: Sequence[float | None]) -> tuple[float | None, float | None]:
    known = [v for v in values if v is not None]
    return (min(known), max(known)) if known else (None, None)


@dataclass(frozen=True)
class Section:
    start_m: float
    end_m: float
    grade_pct: float  # signed: positive uphill, negative downhill


def steepest_sections(
    distances: Sequence[float],
    values: Sequence[float | None],
    window_m: float = 200,
    top: int = 3,
) -> list[Section]:
    """The `top` steepest non-overlapping windows of about `window_m`, by absolute grade."""
    candidates: list[Section] = []
    j = 0
    for i, (start, value) in enumerate(zip(distances, values, strict=True)):
        j = max(j, i + 1)
        while j < len(distances) and distances[j] - start < window_m:
            j += 1
        if j >= len(distances):
            break
        end_value = values[j]
        if value is None or end_value is None:
            continue
        grade = (end_value - value) / (distances[j] - start) * 100
        candidates.append(Section(start, distances[j], round(grade, 1)))
    chosen: list[Section] = []
    for section in sorted(candidates, key=lambda s: abs(s.grade_pct), reverse=True):
        if all(section.end_m <= c.start_m or section.start_m >= c.end_m for c in chosen):
            chosen.append(section)
            if len(chosen) == top:
                break
    return chosen
