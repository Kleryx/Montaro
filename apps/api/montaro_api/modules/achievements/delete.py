"""Account deletion: the unlocked achievements of the user go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.achievements.schema import USER_ACHIEVEMENTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[USER_ACHIEVEMENTS].delete_many({"user_id": user_id})
