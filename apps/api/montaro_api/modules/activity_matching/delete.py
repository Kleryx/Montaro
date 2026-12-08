"""Account deletion: the recognized trails of the user's activities go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.activity_matching.schema import ACTIVITY_MATCHES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[ACTIVITY_MATCHES].delete_many({"user_id": user_id})
