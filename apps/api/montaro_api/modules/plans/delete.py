"""Account deletion: the user's plans go (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.plans.schema import PLANS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[PLANS].delete_many({"user_id": user_id})
