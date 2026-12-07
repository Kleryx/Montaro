"""Account deletion: the user's retired-trail notification rows go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.retired_notifications.schema import RETIRED_NOTIFICATIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[RETIRED_NOTIFICATIONS].delete_many({"user_id": user_id})
