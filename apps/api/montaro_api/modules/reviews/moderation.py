"""Moderation handler for `review` targets (used by the moderation queue, issue #55).

Methods take the database and the id of the target. A hidden review leaves the summary and is
listed only to its author; deleting it also removes its helpful marks.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.reviews import service
from montaro_api.modules.reviews.schema import REVIEWS


class ReviewModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        review = await db[REVIEWS].find_one({"_id": target_id})
        if review is None:
            return None
        author = await db[m.USERS].find_one({"_id": review["user_id"]})
        return {
            "text": f"{review['rating']}/5 · {review['hiked_on']}\n{review['text']}".rstrip(),
            "image_url": None,
            "author": {
                "id": review["user_id"],
                "display_name": author["display_name"] if author else "",
            },
        }

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[REVIEWS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[REVIEWS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await service.delete_review_by_id(db, target_id)


HANDLERS = {"review": ReviewModeration()}
