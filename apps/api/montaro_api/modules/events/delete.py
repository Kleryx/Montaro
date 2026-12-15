"""Account deletion: the events the user proposed go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.events.schema import EVENTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[EVENTS].delete_many({"user_id": user_id})
