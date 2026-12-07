"""Account deletion: the user's reports (with their confirmations) and own confirmations go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.hazards.schema import HAZARD_CONFIRMATIONS, HAZARDS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [h["_id"] async for h in db[HAZARDS].find({"author_id": user_id}, {"_id": 1})]
    if ids:
        await db[HAZARD_CONFIRMATIONS].delete_many({"hazard_id": {"$in": ids}})
        await db[HAZARDS].delete_many({"_id": {"$in": ids}})
    await db[HAZARD_CONFIRMATIONS].delete_many({"user_id": user_id})
