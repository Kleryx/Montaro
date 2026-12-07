"""Account deletion: the user's trail reports go, with the photos attached to them."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.trail_reports.moderation import delete_reports
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    ids = [r["_id"] async for r in db[TRAIL_REPORTS].find({"author_id": user_id}, {"_id": 1})]
    await delete_reports(db, ids)
