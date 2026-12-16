"""Account deletion: devices, preferences, the inbox and the send log are removed."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.notifications.schema import DEVICES, INBOX, NOTIFICATION_LOG, NOTIFICATION_PREFS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[DEVICES].delete_many({"user_id": user_id})
    await db[NOTIFICATION_PREFS].delete_one({"_id": user_id})
    await db[INBOX].delete_many({"user_id": user_id})
    await db[NOTIFICATION_LOG].delete_many({"user_id": user_id})
