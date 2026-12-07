"""Account deletion: the user's trip plans (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.trip_plans.schema import TRIP_PLANS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[TRIP_PLANS].delete_many({"user_id": user_id})
