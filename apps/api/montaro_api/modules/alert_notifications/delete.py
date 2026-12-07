"""Account deletion: the user's alert notification rows go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.alert_notifications.schema import ALERT_NOTIFICATIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[ALERT_NOTIFICATIONS].delete_many({"user_id": user_id})
