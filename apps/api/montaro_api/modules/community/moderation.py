"""Moderation handlers for `post` and `comment` targets (moderation queue, issue #55).

Methods take the database and the id of the target. A hidden post or comment is shown only to its
author (a hidden post takes its comments with it); deleting one removes its comments, reactions
and saves.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.community import service
from montaro_api.modules.community.schema import COMMENTS, POSTS


async def _preview(db: Database, collection: str, target_id: uuid.UUID) -> dict[str, Any] | None:
    doc = await db[collection].find_one({"_id": target_id})
    if doc is None:
        return None
    author = await db[m.USERS].find_one({"_id": doc["author_id"]})
    return {
        "text": doc["text"],
        "image_url": None,
        "author": {
            "id": doc["author_id"],
            "display_name": author["display_name"] if author else "",
        },
    }


class PostModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        return await _preview(db, POSTS, target_id)

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[POSTS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[POSTS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await service.delete_post_by_id(db, target_id)


class CommentModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        return await _preview(db, COMMENTS, target_id)

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[COMMENTS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[COMMENTS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await service.delete_comment_by_id(db, target_id)


HANDLERS = {"post": PostModeration(), "comment": CommentModeration()}
