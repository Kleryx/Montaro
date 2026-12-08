"""Personal pace factor from the user's own activities only.

factor = median of `moving_time_s / din33466_duration_s(distance, ascent, descent)` over the last
10 activities of the type with at least 3 km and known statistics, clamped to 0.6-1.6.
Fewer than 3 usable activities give `None`: no guess from too little data.
"""

import statistics
import uuid

from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core.db import Database
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.pace.schemas import Pace

MIN_DISTANCE_M = 3000
LAST_N = 10
MIN_ACTIVITIES = 3
FACTOR_MIN = 0.6
FACTOR_MAX = 1.6


def pace_factor(ratios: list[float]) -> float | None:
    if len(ratios) < MIN_ACTIVITIES:
        return None
    median = statistics.median(ratios)
    return round(min(FACTOR_MAX, max(FACTOR_MIN, median)), 2)


def ratio(doc: dict) -> float | None:
    expected = din33466_duration_s(doc.get("distance_m"), doc.get("ascent_m"), doc.get("descent_m"))
    moving = doc.get("moving_time_s")
    if not expected or not moving or moving <= 0:
        return None
    return float(moving) / expected


async def personal_pace(db: Database, user_id: uuid.UUID, activity_type: str) -> Pace:
    cursor = (
        db[ACTIVITIES]
        .find(
            {
                "user_id": user_id,
                "type": activity_type,
                "distance_m": {"$gte": MIN_DISTANCE_M},
                "moving_time_s": {"$gt": 0},
                "ascent_m": {"$ne": None},
                "descent_m": {"$ne": None},
            },
            {"distance_m": 1, "moving_time_s": 1, "ascent_m": 1, "descent_m": 1},
        )
        .sort([("started_at", -1), ("_id", -1)])
        .limit(LAST_N)
    )
    ratios = [r for doc in await cursor.to_list(LAST_N) if (r := ratio(doc)) is not None]
    return Pace(factor=pace_factor(ratios), based_on=len(ratios), activity_type=activity_type)
