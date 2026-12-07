"""Account deletion: the user's requests go; decisions they made as admin lose the link."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.org_verification.schema import ORG_REQUESTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[ORG_REQUESTS].delete_many({"user_id": user_id})
    await db[ORG_REQUESTS].update_many({"decided_by": user_id}, {"$set": {"decided_by": None}})
