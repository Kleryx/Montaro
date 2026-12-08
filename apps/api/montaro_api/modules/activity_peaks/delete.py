"""Account deletion: the peaks reached and the scan marks of the user go."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.activity_peaks.schema import ACTIVITY_PEAK_SCANS, ACTIVITY_PEAKS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[ACTIVITY_PEAKS].delete_many({"user_id": user_id})
    await db[ACTIVITY_PEAK_SCANS].delete_many({"user_id": user_id})
