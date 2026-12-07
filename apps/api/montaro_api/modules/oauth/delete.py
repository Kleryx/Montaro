"""Account deletion: the linked identities go with the account (the old `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.oauth.schema import OAUTH_IDENTITIES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[OAUTH_IDENTITIES].delete_many({"user_id": user_id})
