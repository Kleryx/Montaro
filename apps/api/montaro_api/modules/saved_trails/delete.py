"""Account deletion: the user's saved trails go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[SAVED_TRAILS].delete_many({"user_id": user_id})
