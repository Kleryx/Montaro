"""Personal data export: the user's trip plans, without the secret tokens."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.trip_plans.schema import TRIP_PLANS
from montaro_api.modules.trip_plans.service import as_export


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [t async for t in db[TRIP_PLANS].find({"user_id": user_id}).sort("created_at", 1)]
    return {"trip_plans": [as_export(t) for t in rows]}
