"""Account deletion: statuses and schedules stay (they describe the hut), without the link to the user."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.hut_status.schema import HUT_PROGRAMS, HUT_STATUS, HUT_STATUS_HISTORY


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    for collection in (HUT_STATUS, HUT_STATUS_HISTORY, HUT_PROGRAMS):
        await db[collection].update_many({"updated_by": user_id}, {"$set": {"updated_by": None}})
