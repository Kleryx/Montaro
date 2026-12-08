"""Account deletion: the user's marking reports go, with the photos attached to them."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.marking_reports.moderation import delete_reports
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [r["_id"] async for r in db[MARKING_REPORTS].find({"user_id": user_id}, {"_id": 1})]
    await delete_reports(db, ids)
