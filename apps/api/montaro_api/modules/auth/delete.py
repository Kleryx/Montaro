"""Account deletion: removes the user's sessions, e-mail tokens and recovery codes."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import EMAIL_TOKENS, RECOVERY_CODES, SESSIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[SESSIONS].delete_many({"user_id": user_id})
    await db[EMAIL_TOKENS].delete_many({"user_id": user_id})
    await db[RECOVERY_CODES].delete_many({"user_id": user_id})
