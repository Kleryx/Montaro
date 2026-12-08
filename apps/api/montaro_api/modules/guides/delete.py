"""Account deletion: the guide profile goes with the account."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.guides.schema import GUIDE_PROFILES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[GUIDE_PROFILES].delete_one({"_id": user_id})
