"""Account deletion: the user's favourite places go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.favorites.schema import FAVORITE_PLACES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[FAVORITE_PLACES].delete_many({"user_id": user_id})
