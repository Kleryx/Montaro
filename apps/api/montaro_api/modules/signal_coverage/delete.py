"""Account deletion: the user's samples and consent go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.signal_coverage.schema import SIGNAL_CONSENTS
from montaro_api.modules.signal_coverage.service import delete_user_samples


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await delete_user_samples(db, user_id)
    await db[SIGNAL_CONSENTS].delete_one({"_id": user_id})
