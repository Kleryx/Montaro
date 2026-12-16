"""Achievements, computed on read from the requesting user's own activities and reached peaks.

Every query filters by `user_id`. Strava imports (`exclude_from_aggregates`) do not count, as in
the other statistics. Figures that are not known (an activity without elevations) add nothing,
they are never guessed. The unlocked ones are stored in `user_achievements`, once, with the
time they were first seen unlocked; the response marks those unlocked by this very read with
`is_new`, so that the page can celebrate them. An unlocked achievement stays unlocked.
"""

import re
import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import structlog

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.text import normalize
from montaro_api.modules.achievements.catalog import CATALOG, MASSIFS, SPECIFIC_PEAKS, Definition
from montaro_api.modules.achievements.schema import USER_ACHIEVEMENTS
from montaro_api.modules.achievements.schemas import Achievement, Achievements
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.activity_peaks.schema import ACTIVITY_PEAKS
from montaro_api.modules.notifications.service import notify

log = structlog.get_logger(__name__)

ZONE = ZoneInfo("Europe/Bucharest")
SEASONS = {
    "spring": (3, 4, 5),
    "summer": (6, 7, 8),
    "autumn": (9, 10, 11),
}


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def _num(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or value < 0:
        return None
    return float(value)


def _has_words(name: str, fragment: str) -> bool:
    return f" {fragment} " in f" {name} "


@dataclass
class Stats:
    activities: list[Document] = field(default_factory=list)
    # Reached peaks: (activity id, poi id, local date of reaching).
    reached: list[tuple[uuid.UUID, uuid.UUID, date]] = field(default_factory=list)
    pois: dict[uuid.UUID, Document] = field(default_factory=dict)
    massif_peaks: dict[str, set[uuid.UUID]] = field(default_factory=dict)

    # ---- peaks
    def visits(self) -> dict[uuid.UUID, int]:
        per: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for activity_id, poi_id, _ in self.reached:
            per[poi_id].add(activity_id)
        return {poi: len(acts) for poi, acts in per.items()}

    def peak_ids(self) -> set[uuid.UUID]:
        return {poi for _, poi, _ in self.reached if poi in self.pois}

    def ele(self, poi_id: uuid.UUID) -> float | None:
        return _num(self.pois[poi_id].get("ele_m"))

    # ---- activities
    def local_dates(self) -> list[date]:
        return [_utc(a["started_at"]).astimezone(ZONE).date() for a in self.activities]


def _peaks_distinct(s: Stats, _p: str) -> float:
    return len(s.peak_ids())


def _peak_max_visits(s: Stats, _p: str) -> float:
    visits = s.visits()
    return max((n for poi, n in visits.items() if poi in s.pois), default=0)


def _max_ele(s: Stats, _p: str) -> float:
    return max((e for p in s.peak_ids() if (e := s.ele(p)) is not None), default=0)


def _peaks_above(s: Stats, p: str) -> float:
    limit = float(p)
    return sum(1 for poi in s.peak_ids() if (e := s.ele(poi)) is not None and e >= limit)


def _massifs_count(s: Stats, _p: str) -> float:
    return sum(1 for ids in s.massif_peaks.values() if ids)


def _massif(s: Stats, p: str) -> float:
    return 1.0 if s.massif_peaks.get(p) else 0.0


def _peak(s: Stats, p: str) -> float:
    for key, fragment, min_ele in SPECIFIC_PEAKS:
        if key != p:
            continue
        for poi in s.peak_ids():
            name = s.pois[poi].get("name_normalized") or normalize(s.pois[poi].get("name")) or ""
            ele = s.ele(poi)
            if _has_words(name, fragment) and ele is not None and ele >= min_ele:
                return 1.0
    return 0.0


def _sum_field(s: Stats, name: str, scale: float) -> float:
    return sum(v for a in s.activities if (v := _num(a.get(name))) is not None) / scale


def _max_field(s: Stats, name: str, scale: float) -> float:
    return max((v for a in s.activities if (v := _num(a.get(name))) is not None), default=0) / scale


def _activities_count(s: Stats, _p: str) -> float:
    return len(s.activities)


def _peaks_per_activity(s: Stats, _p: str) -> float:
    per: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
    for activity_id, poi_id, _ in s.reached:
        if poi_id in s.pois:
            per[activity_id].add(poi_id)
    return max((len(v) for v in per.values()), default=0)


def _trails_distinct(s: Stats, _p: str) -> float:
    return len({a["trail_id"] for a in s.activities if a.get("trail_id") is not None})


def _trail_activities(s: Stats, _p: str) -> float:
    return sum(1 for a in s.activities if a.get("trail_id") is not None)


def _months_distinct(s: Stats, _p: str) -> float:
    return len({d.month for d in s.local_dates()})


def _years_active(s: Stats, _p: str) -> float:
    return len({d.year for d in s.local_dates()})


def _longest_run(values: set[int]) -> int:
    best = 0
    for v in values:
        if v - 1 not in values:
            length = 1
            while v + length in values:
                length += 1
            best = max(best, length)
    return best


def _monday_offset(d: date) -> timedelta:
    return timedelta(days=d.weekday())


def _week_streak(s: Stats, _p: str) -> float:
    # Longest run ever, not the current one: a pause never takes anything away.
    return _longest_run({d.toordinal() // 7 for d in (x - _monday_offset(x) for x in s.local_dates())})


def _month_streak(s: Stats, _p: str) -> float:
    return _longest_run({d.year * 12 + d.month for d in s.local_dates()})


def _types_distinct(s: Stats, _p: str) -> float:
    return len({a["type"] for a in s.activities if a.get("type") and a["type"] != "other"})


def _type_count(s: Stats, p: str) -> float:
    return sum(1 for a in s.activities if a.get("type") == p)


def _season_peaks(s: Stats, p: str) -> float:
    months = SEASONS[p]
    return len({poi for _, poi, d in s.reached if poi in s.pois and d.month in months})


def _season_year(s: Stats, _p: str) -> float:
    per_year: dict[int, set[str]] = defaultdict(set)
    for _, poi, d in s.reached:
        if poi not in s.pois:
            continue
        for name, months in SEASONS.items():
            if d.month in months:
                per_year[d.year].add(name)
    return max((len(v) for v in per_year.values()), default=0)


Metric = Callable[[Stats, str], float]

METRICS: dict[str, Metric] = {
    "peaks_distinct": _peaks_distinct,
    "peak_max_visits": _peak_max_visits,
    "max_ele": _max_ele,
    "peaks_above": _peaks_above,
    "massifs_count": _massifs_count,
    "massif": _massif,
    "peak": _peak,
    "dist_total_km": lambda s, _p: _sum_field(s, "distance_m", 1000),
    "dist_single_km": lambda s, _p: _max_field(s, "distance_m", 1000),
    "ascent_total_m": lambda s, _p: _sum_field(s, "ascent_m", 1),
    "ascent_single_m": lambda s, _p: _max_field(s, "ascent_m", 1),
    "activities_count": _activities_count,
    "peaks_per_activity": _peaks_per_activity,
    "trails_distinct": _trails_distinct,
    "trail_activities": _trail_activities,
    "months_distinct": _months_distinct,
    "years_active": _years_active,
    "week_streak": _week_streak,
    "month_streak": _month_streak,
    "types_distinct": _types_distinct,
    "type_count": _type_count,
    "hours_total": lambda s, _p: _sum_field(s, "moving_time_s", 3600),
    "hours_single": lambda s, _p: _max_field(s, "moving_time_s", 3600),
    "season_peaks": _season_peaks,
    "season_year": _season_year,
}


def evaluate(definition: Definition, stats: Stats) -> float:
    name, _, param = definition.metric.partition(":")
    return float(METRICS[name](stats, param))


async def _massif_peaks(db: Database, peak_ids: list[uuid.UUID]) -> dict[str, set[uuid.UUID]]:
    """Which of the user's peaks lie inside each of the catalog's massifs (a geo query each)."""
    result: dict[str, set[uuid.UUID]] = {key: set() for key in MASSIFS}
    if not peak_ids:
        return result
    pattern = "(^| )(" + "|".join(re.escape(k) for k in MASSIFS) + ")( |$)"
    query = {"kind": "massif", "name_normalized": {"$regex": pattern}, "geom": {"$exists": True}}
    async for area in db[m.AREAS].find(query, {"name_normalized": 1, "geom": 1}):
        keys = [k for k in MASSIFS if _has_words(area["name_normalized"], k)]
        inside = {
            p["_id"]
            async for p in db[m.POIS].find(
                {"_id": {"$in": peak_ids}, "geom": {"$geoWithin": {"$geometry": area["geom"]}}},
                {"_id": 1},
            )
        }
        for key in keys:
            result[key] |= inside
    return result


async def collect(db: Database, user_id: uuid.UUID) -> Stats:
    activities = await db[ACTIVITIES].find(
        {"user_id": user_id, "exclude_from_aggregates": {"$ne": True}},
        {
            "type": 1,
            "started_at": 1,
            "distance_m": 1,
            "moving_time_s": 1,
            "ascent_m": 1,
            "trail_id": 1,
        },
    ).to_list(None)
    stats = Stats(activities=activities)
    alive = {a["_id"] for a in activities}
    rows = await db[ACTIVITY_PEAKS].find(
        {"user_id": user_id}, {"activity_id": 1, "poi_id": 1, "reached_at": 1}
    ).to_list(None)
    stats.reached = [
        (r["activity_id"], r["poi_id"], _utc(r["reached_at"]).astimezone(ZONE).date())
        for r in rows
        if r["activity_id"] in alive
    ]
    ids = list({poi for _, poi, _ in stats.reached})
    if ids:
        cursor = db[m.POIS].find({"_id": {"$in": ids}}, {"name": 1, "name_normalized": 1, "ele_m": 1})
        stats.pois = {doc["_id"]: doc async for doc in cursor}
    stats.massif_peaks = await _massif_peaks(db, list(stats.pois))
    return stats


async def _notify_new(db: Database, user_id: uuid.UUID, new: int) -> None:
    """One notification for everything unlocked in this evaluation, so that a first look at a
    long history is not a flood. Awarding is done above; this only tells the person. A delivery
    problem never fails the request."""
    if new == 0:
        return
    try:
        await notify(
            db,
            user_id,
            "achievement",
            title={
                "ro": "Realizare nouă" if new == 1 else "Realizări noi",
                "en": "New achievement" if new == 1 else "New achievements",
            },
            body={
                "ro": "Ai deblocat o realizare nouă." if new == 1 else f"Ai deblocat {new} realizări noi.",
                "en": "You unlocked a new achievement."
                if new == 1
                else f"You unlocked {new} new achievements.",
            },
            url="/account",
        )
    except Exception:  # noqa: BLE001 - the notification must never break the page
        log.warning("achievement_notification_failed")


async def my_achievements(db: Database, user_id: uuid.UUID) -> Achievements:
    stats = await collect(db, user_id)
    stored = {
        d["achievement_id"]: _utc(d["unlocked_at"])
        async for d in db[USER_ACHIEVEMENTS].find({"user_id": user_id})
    }
    now = datetime.now(UTC)
    items: list[Achievement] = []
    for definition in CATALOG:
        current = evaluate(definition, stats)
        unlocked_at = stored.get(definition.id)
        is_new = False
        if unlocked_at is None and current >= definition.target:
            result = await db[USER_ACHIEVEMENTS].update_one(
                {"user_id": user_id, "achievement_id": definition.id},
                {"$setOnInsert": {"_id": uuid.uuid4(), "unlocked_at": now}},
                upsert=True,
            )
            unlocked_at = now
            is_new = result.upserted_id is not None
        if unlocked_at is not None:
            current = max(current, definition.target)
        items.append(
            Achievement(
                id=definition.id,
                group=definition.group,
                tier=definition.tier,  # type: ignore[arg-type]
                unit=definition.unit,  # type: ignore[arg-type]
                target=definition.target,
                current=round(min(current, definition.target), 1),
                unlocked_at=unlocked_at,
                is_new=is_new,
            )
        )
    await _notify_new(db, user_id, sum(1 for i in items if i.is_new))
    return Achievements(
        unlocked=sum(1 for i in items if i.unlocked_at is not None), total=len(items), items=items
    )
