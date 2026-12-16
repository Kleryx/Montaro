"""The choice of a person about who may follow them (#1337); kept apart so that `service.py` can
use it without importing the profile module."""

import uuid

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.community.profiles_schema import PROFILES


async def ensure_may_follow(db: Database, followee_id: uuid.UUID) -> None:
    """403 when the person turned following off. Without a profile everybody may follow."""
    profile = await db[PROFILES].find_one({"_id": followee_id}, {"who_can_follow": 1})
    if profile is not None and profile["who_can_follow"] == "nobody":
        raise AppError("follow_not_allowed", 403, "This person does not accept new followers.")
