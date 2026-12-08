"""Account deletion: the user's consent goes. The weekly counts hold no user id."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.park_insights.schema import AGGREGATE_OPT_INS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[AGGREGATE_OPT_INS].delete_one({"_id": user_id})
