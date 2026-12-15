"""Account deletion: the user's plans go (the former `ON DELETE CASCADE`), and so do the shares
they gave or received."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.plans.schema import PLAN_SHARES, PLANS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[PLANS].delete_many({"user_id": user_id})
    await db[PLAN_SHARES].delete_many({"$or": [{"owner_id": user_id}, {"recipient_id": user_id}]})
