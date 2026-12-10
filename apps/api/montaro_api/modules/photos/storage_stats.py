"""Space taken by photos, for the admin page (#752)."""

from datetime import timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos.schema import PHOTO_STORAGE_REPORTS, PHOTOS, SOURCES
from montaro_api.modules.photos.schemas import BucketReport, DayGrowth, SourceUsage, StorageStats
from montaro_api.modules.photos.service import ROMANIA

DAYS = 30
_SIZE = {"$ifNull": ["$size_bytes", None]}  # null when the size was never recorded
# Rejected photos are not counted as used space (the cleanup deletes their files).
COUNTED = {"status": {"$ne": "rejected"}}


async def storage_stats(db: Database) -> StorageStats:
    now = m.now()
    first_day = (now.astimezone(ROMANIA) - timedelta(days=DAYS - 1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    totals: dict[str, dict[str, int]] = {s: {"photos": 0, "bytes": 0} for s in SOURCES}
    recent: dict[str, dict[str, int]] = {s: {"photos": 0, "bytes": 0} for s in SOURCES}
    unsized = 0
    live: dict[str, Any] = {"files_deleted_at": None}

    async for row in db[PHOTOS].aggregate(
        [
            {"$match": {**COUNTED, **live}},
            {
                "$group": {
                    "_id": {"$ifNull": ["$source", "user"]},
                    "photos": {"$sum": 1},
                    "bytes": {"$sum": {"$ifNull": ["$size_bytes", 0]}},
                    "unsized": {"$sum": {"$cond": [{"$eq": [_SIZE, None]}, 1, 0]}},
                }
            },
        ]
    ):
        totals[row["_id"]] = {"photos": row["photos"], "bytes": row["bytes"]}
        unsized += row["unsized"]

    async for row in db[PHOTOS].aggregate(
        [
            {"$match": {**COUNTED, **live, "created_at": {"$gte": first_day}}},
            {
                "$group": {
                    "_id": {"$ifNull": ["$source", "user"]},
                    "photos": {"$sum": 1},
                    "bytes": {"$sum": {"$ifNull": ["$size_bytes", 0]}},
                }
            },
        ]
    ):
        recent[row["_id"]] = {"photos": row["photos"], "bytes": row["bytes"]}

    per_day: dict[str, dict[str, int]] = {}
    async for row in db[PHOTOS].aggregate(
        [
            {"$match": {**COUNTED, **live, "created_at": {"$gte": first_day}}},
            {
                "$group": {
                    "_id": {
                        "$dateToString": {
                            "format": "%Y-%m-%d",
                            "date": "$created_at",
                            "timezone": "Europe/Bucharest",
                        }
                    },
                    "photos": {"$sum": 1},
                    "bytes": {"$sum": {"$ifNull": ["$size_bytes", 0]}},
                }
            },
        ]
    ):
        per_day[row["_id"]] = {"photos": row["photos"], "bytes": row["bytes"]}

    growth = []
    for offset in range(DAYS):
        day = (first_day + timedelta(days=offset)).strftime("%Y-%m-%d")
        entry = per_day.get(day, {"photos": 0, "bytes": 0})
        growth.append(DayGrowth(date=day, photos=entry["photos"], bytes=entry["bytes"]))

    report = await db[PHOTO_STORAGE_REPORTS].find_one({"_id": "latest"})
    return StorageStats(
        sources=[
            SourceUsage(
                source=source,  # type: ignore[arg-type]
                photos=totals[source]["photos"],
                bytes=totals[source]["bytes"],
                added_30d_photos=recent[source]["photos"],
                added_30d_bytes=recent[source]["bytes"],
            )
            for source in SOURCES
        ],
        growth=growth,
        photos_total=sum(t["photos"] for t in totals.values()),
        bytes_total=sum(t["bytes"] for t in totals.values()),
        photos_without_size=unsized,
        bucket=BucketReport(
            run_at=report["run_at"],
            objects=report["objects"],
            bytes=report["bytes"],
            rejected_deleted=report["rejected_deleted"],
            orphan_photos_deleted=report["orphan_photos_deleted"],
            orphan_uploads_deleted=report["orphan_uploads_deleted"],
        )
        if report
        else None,
    )
