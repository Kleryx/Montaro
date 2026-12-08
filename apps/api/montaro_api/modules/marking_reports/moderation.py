"""Moderation handler for `marking_report` targets (used by the moderation queue, issue #55).

Methods take the database and the id of the target. A hidden report leaves the public list and
the editors' list; its `status` is kept.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS
from montaro_api.modules.photos.moderation import HANDLERS as PHOTO_HANDLERS
from montaro_api.modules.photos.schema import PHOTOS


async def delete_reports(db: Database, report_ids: list[uuid.UUID]) -> None:
    """Deletes the reports and the photos attached to them (with their stored files)."""
    if not report_ids:
        return
    photos = PHOTO_HANDLERS["photo"]
    async for photo in db[PHOTOS].find(
        {"target_type": "marking_report", "target_id": {"$in": report_ids}}, {"_id": 1}
    ):
        await photos.delete(db, photo["_id"])
    await db[MARKING_REPORTS].delete_many({"_id": {"$in": report_ids}})


class MarkingReportModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        report = await db[MARKING_REPORTS].find_one({"_id": target_id})
        if report is None:
            return None
        author = await db[m.USERS].find_one({"_id": report["user_id"]})
        return {
            "text": f"{report['kind']}: {report['text']}" if report["text"] else report["kind"],
            "image_url": None,
            "author": {
                "id": report["user_id"],
                "display_name": author["display_name"] if author else "",
            },
        }

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[MARKING_REPORTS].update_one(
            {"_id": target_id}, {"$set": m.touch({"hidden": True})}
        )

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[MARKING_REPORTS].update_one(
            {"_id": target_id}, {"$set": m.touch({"hidden": False})}
        )

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await delete_reports(db, [target_id])


HANDLERS = {"marking_report": MarkingReportModeration()}
