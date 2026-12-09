"""Account deletion: the notes the user wrote while testing are removed with the account."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.feedback_notes.schema import FEEDBACK_NOTES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[FEEDBACK_NOTES].delete_many({"user_id": user_id})
