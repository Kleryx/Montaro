"""Every Monday at 03:30 UTC: the statistics of the finished weeks."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.park_insights.service import aggregate_recent


async def aggregate_park_insights(ctx: dict[str, Any]) -> dict[str, int]:
    return {"rows": await aggregate_recent(database_of(get_client()))}


JOBS = [aggregate_park_insights]
CRON_JOBS = [cron(aggregate_park_insights, weekday="mon", hour=3, minute=30)]
