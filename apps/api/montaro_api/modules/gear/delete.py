"""Account deletion: lists, inventory and expiry reminders go (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.gear.schema import GEAR_EXPIRY_NOTIFICATIONS, GEAR_INVENTORY, GEAR_LISTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[GEAR_LISTS].delete_many({"user_id": user_id})
    await db[GEAR_INVENTORY].delete_many({"user_id": user_id})
    await db[GEAR_EXPIRY_NOTIFICATIONS].delete_many({"user_id": user_id})
