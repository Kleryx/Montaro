"""Overnight places and automatic split of a route into days (pure geometry, no database).

A route is a list of 3D vertices `(lon, lat, elevation)`. The split walks the route day by day:
from the start of a day it looks for the places to sleep (OSM huts, shelters and camp sites that
lie within `MAX_OFFSET_M` of the route) whose DIN 33466 duration from the start of the day is
within `WINDOW_S` of the target and takes the closest one. Without such a place the day is cut
where the target duration is reached and it has no overnight place (`overnight_poi: None`).
Elevations are never guessed: a route with an unknown elevation cannot be split.
"""

import bisect
import math
from dataclasses import dataclass

from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]
from pyproj import Geod

OVERNIGHT_CATEGORIES = ("alpine_hut", "wilderness_hut", "shelter", "camp_site")
MAX_OFFSET_M = 300.0
WINDOW_S = 5400  # 1.5 h
MIN_TARGET_H = 4
MAX_TARGET_H = 9
MAX_DAYS = 30

_GEOD = Geod(ellps="WGS84")
_M_PER_DEG = 111_320.0

Vertex = tuple[float, float, float | None]


class ElevationUnknownError(Exception):
    """A vertex of the route has no elevation, so no duration can be computed."""


@dataclass(frozen=True)
class Candidate:
    """A place to sleep, as read from the database."""

    id: str
    name: str | None
    category: str
    lon: float
    lat: float


@dataclass(frozen=True)
class Placed:
    candidate: Candidate
    along_m: float
    offset_m: float


@dataclass(frozen=True)
class DayPlan:
    day_number: int
    start_m: float
    end_m: float
    length_m: int
    ascent_m: int
    descent_m: int
    duration_s: int
    overnight: Placed | None


class Route:
    """Cumulative distance, ascent and descent per vertex, queried at any distance."""

    def __init__(self, vertices: list[Vertex]) -> None:
        if len(vertices) < 2:
            raise ValueError("a route has at least two vertices")
        if any(v[2] is None for v in vertices):
            raise ElevationUnknownError
        self.vertices = vertices
        self.cum = [0.0]
        self.up = [0.0]
        self.down = [0.0]
        for a, b in zip(vertices, vertices[1:], strict=False):
            self.cum.append(self.cum[-1] + _GEOD.inv(a[0], a[1], b[0], b[1])[2])
            delta = (b[2] or 0.0) - (a[2] or 0.0)
            self.up.append(self.up[-1] + max(delta, 0.0))
            self.down.append(self.down[-1] + max(-delta, 0.0))

    @property
    def length_m(self) -> float:
        return self.cum[-1]

    def _at(self, series: list[float], distance_m: float) -> float:
        d = min(max(distance_m, 0.0), self.cum[-1])
        i = min(bisect.bisect_right(self.cum, d) - 1, len(self.cum) - 2)
        span = self.cum[i + 1] - self.cum[i]
        fraction = 0.0 if span == 0 else (d - self.cum[i]) / span
        return series[i] + fraction * (series[i + 1] - series[i])

    def duration_s(self, start_m: float, end_m: float) -> int:
        """DIN 33466 duration of the stretch between two distances along the route."""
        ascent = self._at(self.up, end_m) - self._at(self.up, start_m)
        descent = self._at(self.down, end_m) - self._at(self.down, start_m)
        seconds = din33466_duration_s(end_m - start_m, ascent, descent)
        return int(seconds or 0)

    def stretch(self, start_m: float, end_m: float) -> tuple[int, int, int, int]:
        """Length, ascent, descent (metres) and duration (seconds) of a stretch."""
        ascent = self._at(self.up, end_m) - self._at(self.up, start_m)
        descent = self._at(self.down, end_m) - self._at(self.down, start_m)
        return (
            round(end_m - start_m),
            round(ascent),
            round(descent),
            self.duration_s(start_m, end_m),
        )

    def _vertex_at(self, distance_m: float) -> Vertex:
        d = min(max(distance_m, 0.0), self.cum[-1])
        i = min(bisect.bisect_right(self.cum, d) - 1, len(self.cum) - 2)
        span = self.cum[i + 1] - self.cum[i]
        fraction = 0.0 if span == 0 else (d - self.cum[i]) / span
        a, b = self.vertices[i], self.vertices[i + 1]
        return (
            a[0] + fraction * (b[0] - a[0]),
            a[1] + fraction * (b[1] - a[1]),
            (a[2] or 0.0) + fraction * ((b[2] or 0.0) - (a[2] or 0.0)),
        )

    def slice(self, start_m: float, end_m: float) -> list[Vertex]:
        """The vertices between two distances, with interpolated first and last positions."""
        inside = [v for v, d in zip(self.vertices, self.cum, strict=True) if start_m < d < end_m]
        return [self._vertex_at(start_m), *inside, self._vertex_at(end_m)]

    def place(self, candidate: Candidate) -> Placed:
        """Nearest point of the route to the candidate (local planar approximation, which is
        precise enough for the 300 m tolerance): distance along the route and offset."""
        scale = math.cos(math.radians(candidate.lat))
        best_offset = math.inf
        best_along = 0.0
        for i in range(len(self.vertices) - 1):
            a, b = self.vertices[i], self.vertices[i + 1]
            ax, ay = (
                (a[0] - candidate.lon) * scale * _M_PER_DEG,
                (a[1] - candidate.lat) * _M_PER_DEG,
            )
            bx, by = (
                (b[0] - candidate.lon) * scale * _M_PER_DEG,
                (b[1] - candidate.lat) * _M_PER_DEG,
            )
            dx, dy = bx - ax, by - ay
            length_sq = dx * dx + dy * dy
            t = 0.0 if length_sq == 0 else min(max(-(ax * dx + ay * dy) / length_sq, 0.0), 1.0)
            offset = math.hypot(ax + t * dx, ay + t * dy)
            if offset < best_offset:
                best_offset = offset
                best_along = self.cum[i] + t * (self.cum[i + 1] - self.cum[i])
        return Placed(candidate, best_along, best_offset)

    def distance_for_duration(self, start_m: float, duration_s: float) -> float:
        """Distance along the route at which the walk from `start_m` takes `duration_s`
        (the end of the route when it takes less)."""
        if self.duration_s(start_m, self.length_m) <= duration_s:
            return self.length_m
        low, high = start_m, self.length_m
        for _ in range(40):
            middle = (low + high) / 2
            if self.duration_s(start_m, middle) < duration_s:
                low = middle
            else:
                high = middle
        return high


def near_route(route: Route, candidates: list[Candidate]) -> list[Placed]:
    """Candidates within 300 m of the route, in walking order."""
    placed = [route.place(c) for c in candidates]
    near = [p for p in placed if p.offset_m <= MAX_OFFSET_M]
    return sorted(near, key=lambda p: (p.along_m, p.candidate.id))


def split(route: Route, places: list[Placed], target_hours: float) -> list[DayPlan]:
    """Days of about `target_hours` each. The last day ends where the route ends and has no
    overnight place. At most `MAX_DAYS` days."""
    target_s = target_hours * 3600
    days: list[DayPlan] = []
    start = 0.0
    while len(days) < MAX_DAYS - 1:
        if route.duration_s(start, route.length_m) <= target_s + WINDOW_S:
            break
        chosen = _best_place(route, places, start, target_s)
        end = chosen.along_m if chosen else route.distance_for_duration(start, target_s)
        if end <= start or end >= route.length_m:
            break
        days.append(_day(route, len(days) + 1, start, end, chosen))
        start = end
    days.append(_day(route, len(days) + 1, start, route.length_m, None))
    return days


def _best_place(route: Route, places: list[Placed], start: float, target_s: float) -> Placed | None:
    best: Placed | None = None
    best_gap = math.inf
    for place in places:
        if place.along_m <= start or place.along_m >= route.length_m:
            continue
        gap = abs(route.duration_s(start, place.along_m) - target_s)
        if gap <= WINDOW_S and gap < best_gap:
            best, best_gap = place, gap
    return best


def _day(route: Route, number: int, start: float, end: float, place: Placed | None) -> DayPlan:
    length, ascent, descent, duration = route.stretch(start, end)
    return DayPlan(number, start, end, length, ascent, descent, duration, place)
