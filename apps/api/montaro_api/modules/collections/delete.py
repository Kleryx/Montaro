"""Account deletion: the user's collections go (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.collections.schema import COLLECTIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[COLLECTIONS].delete_many({"user_id": user_id})
