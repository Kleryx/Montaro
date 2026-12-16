"""Account deletion: shares, their positions and the fixed link are removed."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.live_share.schema import LIVE_LINKS, LIVE_POSITIONS, LIVE_SHARES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [s["_id"] async for s in db[LIVE_SHARES].find({"user_id": user_id}, {"_id": 1})]
    if ids:
        await db[LIVE_POSITIONS].delete_many({"share_id": {"$in": ids}})
    await db[LIVE_SHARES].delete_many({"user_id": user_id})
    await db[LIVE_LINKS].delete_one({"_id": user_id})
