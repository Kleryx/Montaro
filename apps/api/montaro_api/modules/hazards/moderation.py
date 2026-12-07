"""Moderation handler for `hazard` targets (used by the moderation queue, issue #55).

Methods take the database and the id of the target.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.hazards.schema import HAZARD_CONFIRMATIONS, HAZARDS


class HazardModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        hazard = await db[HAZARDS].find_one({"_id": target_id})
        if hazard is None:
            return None
        author = await db[m.USERS].find_one({"_id": hazard["author_id"]})
        return {
            "text": hazard["text"],
            "image_url": None,
            "author": {
                "id": hazard["author_id"],
                "display_name": author["display_name"] if author else "",
            },
        }

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[HAZARDS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[HAZARDS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await db[HAZARD_CONFIRMATIONS].delete_many({"hazard_id": target_id})
        await db[HAZARDS].delete_one({"_id": target_id})


HANDLERS = {"hazard": HazardModeration()}
