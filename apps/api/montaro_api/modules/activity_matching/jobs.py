"""Every 10 minutes: recognize the trail of the activities that were not processed yet."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.activity_matching.service import match_new_activities


async def match_activities(ctx: dict[str, Any]) -> dict[str, int]:
    return await match_new_activities(database_of(get_client()))


JOBS = [match_activities]
CRON_JOBS = [cron(match_activities, minute=set(range(0, 60, 10)))]
