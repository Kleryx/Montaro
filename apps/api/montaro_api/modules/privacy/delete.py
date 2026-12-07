"""Account deletion: the user's privacy zones go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.privacy.schema import PRIVACY_ZONES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[PRIVACY_ZONES].delete_many({"user_id": user_id})
