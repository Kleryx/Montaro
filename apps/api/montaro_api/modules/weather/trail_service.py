"""Forecast at the key points of a trail: start, highest point and end.

The points come from the trail geometry and its stored profile; each gets its own forecast
through the cached `get_forecast`, so a failing point (without a fallback) fails the whole answer.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from pyproj import Geod
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_gpx.service import Line, cumulative_m, lines_of, part_ranges
from montaro_api.modules.trail_profile.service import ProfileData, load_profile_data
from montaro_api.modules.weather import service
from montaro_api.modules.weather.providers import RO_TZ, WeatherProvider
from montaro_api.modules.weather.trail_schemas import PointForecast, TrailWeather

MAX_DAYS_AHEAD = 6
END_MIN_DISTANCE_M = 500.0
POI_RADIUS_M = 300
_GEOD = Geod(ellps="WGS84")


@dataclass
class KeyPoint:
    kind: str
    lon: float
    lat: float
    ele_m: float | None


def today_ro(now: datetime) -> date:
    return now.astimezone(RO_TZ).date()


def check_date(day: date, now: datetime) -> None:
    today = today_ro(now)
    if not today <= day <= today + timedelta(days=MAX_DAYS_AHEAD):
        raise AppError(
            "date_out_of_range",
            422,
            "The date must be between today and six days ahead (Romania time).",
            {"min": today.isoformat(), "max": (today + timedelta(days=MAX_DAYS_AHEAD)).isoformat()},
        )


def coordinate_at(line: Line, offset_m: float) -> tuple[float, float]:
    """The point `offset_m` along a line, interpolated linearly between its vertices."""
    distances = cumulative_m(line)
    if offset_m <= 0:
        return line[0][0], line[0][1]
    for i in range(1, len(line)):
        if offset_m <= distances[i]:
            span = distances[i] - distances[i - 1]
            t = 0.0 if span == 0 else (offset_m - distances[i - 1]) / span
            a, b = line[i - 1], line[i]
            return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
    return line[-1][0], line[-1][1]


def locate(lines: list[Line], data: ProfileData, distance_m: float) -> tuple[float, float]:
    """Longitude/latitude at a distance of the profile (parts laid out as the profile has them)."""
    ranges = part_ranges(data, lines)
    for line, (low, high) in zip(lines, ranges, strict=True):
        if low <= distance_m <= high:
            return coordinate_at(line, distance_m - low)
    nearest = min(range(len(lines)), key=lambda i: abs(ranges[i][0] - distance_m))
    return coordinate_at(lines[nearest], distance_m - ranges[nearest][0])


def highest_index(data: ProfileData) -> int | None:
    known = [(e, -i) for i, e in enumerate(data.elevations_m) if e is not None]
    return -max(known)[1] if known else None


async def load_profile(db: Database, trail: Document) -> ProfileData | None:
    try:
        return await load_profile_data(db, trail)
    except AppError as error:
        if error.code == "profile_not_ready":
            return None
        raise


def key_points(trail: Document, data: ProfileData | None) -> list[KeyPoint]:
    lines = lines_of(trail["geom"])
    if not lines:
        return []
    first, last = lines[0][0], lines[-1][-1]
    start_ele = end_ele = None
    if data is not None:
        start_ele = data.elevations_m[data.parts[0][0]]
        end_ele = data.elevations_m[data.parts[-1][1]]
    points = [KeyPoint("start", first[0], first[1], start_ele)]
    if data is not None and (index := highest_index(data)) is not None:
        lon, lat = locate(lines, data, data.distances_m[index])
        points.append(KeyPoint("highest", lon, lat, data.elevations_m[index]))
    if not trail.get("is_loop"):
        gap = _GEOD.inv(first[0], first[1], last[0], last[1])[2]
        if gap > END_MIN_DISTANCE_M:
            points.append(KeyPoint("end", last[0], last[1], end_ele))
    return points


async def nearest_poi_name(db: Database, lon: float, lat: float) -> str | None:
    poi = await db[m.POIS].find_one(
        {
            "status": "active",
            "name": {"$nin": [None, ""]},
            "geom": {
                "$nearSphere": {
                    "$geometry": {"type": "Point", "coordinates": [lon, lat]},
                    "$maxDistance": POI_RADIUS_M,
                }
            },
        }
    )
    return None if poi is None else str(poi["name"])


async def trail_weather(
    db: Database,
    redis: Redis,
    provider: WeatherProvider,
    trail: Document,
    day: date,
    *,
    daily_limit: int,
    now: datetime | None = None,
) -> TrailWeather:
    now = now or datetime.now(UTC)
    points = key_points(trail, await load_profile(db, trail))
    results = []
    for point in points:
        # Any failure without a fallback is the answer: no partial results.
        results.append(
            await service.get_forecast(
                redis,
                provider,
                lat=point.lat,
                lon=point.lon,
                ele_m=point.ele_m,
                day=day,
                daily_limit=daily_limit,
                now=now,
            )
        )
    out = []
    for point, result in zip(points, results, strict=True):
        forecast = result.forecast
        out.append(
            PointForecast(
                kind=point.kind,  # type: ignore[arg-type]
                name=await nearest_poi_name(db, point.lon, point.lat),
                lon=point.lon,
                lat=point.lat,
                ele_m=point.ele_m,
                hourly=forecast.hourly,
                daily=next((d for d in forecast.daily if d.date == day), None),
                freezing_level_m=forecast.freezing_level_m,
            )
        )
    generated = [r.forecast.generated_at for r in results if r.forecast.generated_at]
    return TrailWeather(
        date=day,
        provider=results[0].forecast.provider,
        generated_at=min(generated) if generated else None,
        fetched_at=min(r.fetched_at for r in results),
        stale=any(r.stale for r in results),
        points=out,
    )
