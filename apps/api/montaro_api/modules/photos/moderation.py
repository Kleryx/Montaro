"""Moderation handler for `photo` targets (used by the moderation queue, issue #55).

Methods take the database and the id of the target. `unhide` also approves a photo that waits for
review; `hide` rejects it. `list_pending` is the review list.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos import service
from montaro_api.modules.photos.schema import PHOTOS

HIDDEN = "hidden_by_moderator"


class PhotoModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        photo = await db[PHOTOS].find_one({"_id": target_id})
        if photo is None:
            return None
        author = await db[m.USERS].find_one({"_id": photo["author_id"]})
        urls = service.to_photo(photo, "").urls
        return {
            "text": photo["caption"] or photo["alt_text"],
            "image_url": urls.medium_1024 if urls else None,
            "author": {
                "id": photo["author_id"],
                "display_name": author["display_name"] if author else "",
            },
        }

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[PHOTOS].update_one(
            {"_id": target_id},
            {"$set": {"status": "rejected", "rejected_reason": HIDDEN, "updated_at": m.now()}},
        )

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        # Only photos that were processed can be shown; a photo rejected for its content cannot.
        await db[PHOTOS].update_one(
            {
                "_id": target_id,
                "status": {"$in": ["pending_review", "rejected"]},
                "files_deleted_at": None,  # once the cleanup removed the files, it is final
                "$or": [{"status": "pending_review"}, {"rejected_reason": HIDDEN}],
            },
            {"$set": {"status": "visible", "rejected_reason": None, "updated_at": m.now()}},
        )

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        photo = await db[PHOTOS].find_one({"_id": target_id})
        if photo is None:
            return
        await service.delete_photo_objects(photo)
        await db[PHOTOS].delete_one({"_id": target_id})
        await service.unlink_from_post(db, photo)

    async def list_pending(self, db: Database, limit: int = 50) -> list[dict[str, Any]]:
        """Photos waiting for review, oldest first."""
        pending = db[PHOTOS].find({"status": "pending_review"}).sort("created_at", 1).limit(limit)
        return [
            {
                "id": photo["_id"],
                "created_at": photo["created_at"],
                "author_id": photo["author_id"],
                "caption": photo["caption"],
                "image_url": (
                    urls.medium_1024 if (urls := service.to_photo(photo, "").urls) else None
                ),
            }
            async for photo in pending
        ]


HANDLERS = {"photo": PhotoModeration()}
