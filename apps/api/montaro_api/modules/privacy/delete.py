"""Account deletion: the user's privacy zones and consents go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.privacy.schema import (
    MEMBER_OPT_INS,
    PLAN_BADGE_OPT_INS,
    PRIVACY_ZONES,
    TRAIL_HEAT_OPT_INS,
)


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[PRIVACY_ZONES].delete_many({"user_id": user_id})
    await db[TRAIL_HEAT_OPT_INS].delete_one({"_id": user_id})
    await db[PLAN_BADGE_OPT_INS].delete_one({"_id": user_id})
    await db[MEMBER_OPT_INS].delete_one({"_id": user_id})
