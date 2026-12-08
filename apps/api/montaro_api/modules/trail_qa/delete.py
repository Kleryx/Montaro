"""Account deletion: the user's questions (with all their answers) and the user's own answers."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [q["_id"] async for q in db[QUESTIONS].find({"user_id": user_id}, {"_id": 1})]
    if ids:
        await db[ANSWERS].delete_many({"question_id": {"$in": ids}})
        await db[QUESTIONS].delete_many({"_id": {"$in": ids}})
    await db[ANSWERS].delete_many({"user_id": user_id})
