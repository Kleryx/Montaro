"""Moderation handlers for `question` and `answer` targets (moderation queue, issue #55).

Methods take the database and the id of the target. A hidden question or answer is listed only to
its author (a hidden question takes its answers with it); deleting a question also deletes its
answers.
"""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.trail_qa import service
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS


async def _preview(db: Database, collection: str, target_id: uuid.UUID) -> dict[str, Any] | None:
    doc = await db[collection].find_one({"_id": target_id})
    if doc is None:
        return None
    author = await db[m.USERS].find_one({"_id": doc["user_id"]})
    return {
        "text": doc["text"],
        "image_url": None,
        "author": {
            "id": doc["user_id"],
            "display_name": author["display_name"] if author else "",
        },
    }


class QuestionModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        return await _preview(db, QUESTIONS, target_id)

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[QUESTIONS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[QUESTIONS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await service.delete_question_by_id(db, target_id)


class AnswerModeration:
    async def preview(self, db: Database, target_id: uuid.UUID) -> dict[str, Any] | None:
        return await _preview(db, ANSWERS, target_id)

    async def hide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[ANSWERS].update_one({"_id": target_id}, {"$set": {"status": "hidden"}})

    async def unhide(self, db: Database, target_id: uuid.UUID) -> None:
        await db[ANSWERS].update_one({"_id": target_id}, {"$set": {"status": "visible"}})

    async def delete(self, db: Database, target_id: uuid.UUID) -> None:
        await db[ANSWERS].delete_one({"_id": target_id})


HANDLERS = {"question": QuestionModeration(), "answer": AnswerModeration()}
