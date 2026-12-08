"""Personal data export: whether the user contributes to the park statistics."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.park_insights.schema import AGGREGATE_OPT_INS


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    doc = await db[AGGREGATE_OPT_INS].find_one({"_id": user_id})
    return {
        "aggregate_opt_in": {
            "enabled": doc is not None,
            "since": doc["created_at"].isoformat().replace("+00:00", "Z") if doc else None,
        }
    }
