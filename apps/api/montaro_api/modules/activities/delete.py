"""Account deletion: the activities and their raw tracks go (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [a["_id"] async for a in db[ACTIVITIES].find({"user_id": user_id}, {"_id": 1})]
    if ids:
        await db[ACTIVITY_TRACKS].delete_many({"activity_id": {"$in": ids}})
    await db[ACTIVITIES].delete_many({"user_id": user_id})
