"""Totals of the user's own activities, grouped by week (Monday), month or year in Romanian time.

MongoDB: a `find` on `activities` filtered by `user_id` (and `type`) in the interval, grouped in
Python, so that weeks start on Monday in Europe/Bucharest whatever the server's time zone. Empty
buckets are returned with zeros, so a chart shows the gaps. Unknown ascent counts as 0 in sums.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from shapely.geometry import LineString, mapping

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.activity_stats.schemas import Bucket, Period, Stats, Totals, TrackCollection

ZONE = ZoneInfo("Europe/Bucharest")
MAX_YEARS = 5
MAX_TRACKS = 1000
SIMPLIFY_DEG = 0.0002  # ~20 m: thin lines on an overview map


def check_interval(start: date, end: date) -> None:
    if end < start:
        raise AppError("invalid_interval", 422, "`to` must not be before `from`.")
    try:
        limit = start.replace(year=start.year + MAX_YEARS)
    except ValueError:  # 29 February
        limit = start.replace(year=start.year + MAX_YEARS, day=28)
    if end >= limit:
        raise AppError("interval_too_long", 422, f"The interval is limited to {MAX_YEARS} years.")


def bucket_start(day: date, period: Period) -> date:
    if period == "week":
        return day - timedelta(days=day.weekday())
    if period == "month":
        return day.replace(day=1)
    return day.replace(month=1, day=1)


def next_start(day: date, period: Period) -> date:
    if period == "week":
        return day + timedelta(days=7)
    if period == "month":
        return date(day.year + (day.month == 12), day.month % 12 + 1, 1)
    return date(day.year + 1, 1, 1)


def _utc_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    lo = datetime.combine(start, time.min, ZONE).astimezone(UTC)
    hi = datetime.combine(end + timedelta(days=1), time.min, ZONE).astimezone(UTC)
    return lo, hi


def _query(user_id: uuid.UUID, start: date, end: date, activity_type: str | None) -> dict:
    lo, hi = _utc_bounds(start, end)
    query: dict[str, Any] = {"user_id": user_id, "started_at": {"$gte": lo, "$lt": hi}}
    if activity_type:
        query["type"] = activity_type
    return query


def local_day(started_at: datetime) -> date:
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=UTC)
    return started_at.astimezone(ZONE).date()


def group(docs: list[dict], start: date, end: date, period: Period) -> tuple[list[Bucket], Totals]:
    sums: dict[date, list[float]] = {}
    day = bucket_start(start, period)
    while day <= end:
        sums[day] = [0, 0.0, 0, 0.0]
        day = next_start(day, period)
    for doc in docs:
        key = bucket_start(local_day(doc["started_at"]), period)
        if key not in sums:
            continue
        row = sums[key]
        row[0] += 1
        row[1] += float(doc.get("distance_m") or 0)
        row[2] += int(doc.get("moving_time_s") or 0)
        row[3] += float(doc.get("ascent_m") or 0)
    buckets = [
        Bucket(
            start=key.isoformat(),
            count=int(r[0]),
            distance_m=round(r[1], 1),
            moving_time_s=int(r[2]),
            ascent_m=round(r[3], 1),
        )
        for key, r in sorted(sums.items())
    ]
    totals = Totals(
        count=sum(b.count for b in buckets),
        distance_m=round(sum(b.distance_m for b in buckets), 1),
        moving_time_s=sum(b.moving_time_s for b in buckets),
        ascent_m=round(sum(b.ascent_m for b in buckets), 1),
    )
    return buckets, totals


async def stats(
    db: Database,
    user_id: uuid.UUID,
    period: Period,
    start: date,
    end: date,
    activity_type: str | None,
) -> Stats:
    check_interval(start, end)
    projection = {"started_at": 1, "distance_m": 1, "moving_time_s": 1, "ascent_m": 1}
    docs = await db[ACTIVITIES].find(_query(user_id, start, end, activity_type), projection).to_list(
        None
    )
    buckets, totals = group(docs, start, end, period)
    return Stats(period=period, buckets=buckets, totals=totals)


async def tracks(
    db: Database, user_id: uuid.UUID, start: date, end: date, activity_type: str | None
) -> TrackCollection:
    """Own tracks only, simplified for an overview map."""
    check_interval(start, end)
    cursor = (
        db[ACTIVITIES]
        .find(_query(user_id, start, end, activity_type), {"geometry": 1, "type": 1})
        .sort([("started_at", -1), ("_id", -1)])
        .limit(MAX_TRACKS + 1)
    )
    docs = await cursor.to_list(MAX_TRACKS + 1)
    features = []
    for doc in docs[:MAX_TRACKS]:
        coords = (doc.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        line = LineString([(c[0], c[1]) for c in coords]).simplify(SIMPLIFY_DEG)
        features.append(
            {
                "type": "Feature",
                "properties": {"id": str(doc["_id"]), "type": doc.get("type")},
                "geometry": mapping(line),
            }
        )
    return TrackCollection(features=features, truncated=len(docs) > MAX_TRACKS)
