"""Moderation handler for `report` targets (used by the moderation queue, issue #55).

Methods take the database and the id of the target. A hidden report leaves the trail's list.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos.moderation import HANDLERS as PHOTO_HANDLERS
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS


async def delete_reports(db: Database, report_ids: list[uuid.UUID]) -> None:
    """Deletes the reports and the photos attached to them (with their stored files)."""
    if not report_ids:
        return
    photos = PHOTO_HANDLERS["photo"]
    async for photo in db[PHOTOS].find(
        {"target_type": "report", "target_id": {"$in": report_ids}}, {"_id": 1}
    ):
        await photos.delete(db, photo["_id"])
    await db[TRAIL_REPORTS].delete_many({"_id": {"$in": report_ids}})


class ReportModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        report = await db[TRAIL_REPORTS].find_one({"_id": target_id})
        if report is None:
            return None
        author = await db[m.USERS].find_one({"_id": report["author_id"]})
        conditions = ", ".join(report["conditions"])
        return {
            "text": f"{conditions}: {report['text']}" if report["text"] else conditions,
            "image_url": None,
            "author": {
                "id": report["author_id"],
                "display_name": author["display_name"] if author else "",
            },
        }

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[TRAIL_REPORTS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[TRAIL_REPORTS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await delete_reports(db, [target_id])


HANDLERS = {"report": ReportModeration()}
