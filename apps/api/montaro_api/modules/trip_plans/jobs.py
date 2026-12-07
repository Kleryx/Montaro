"""Every minute: tell contacts about overdue trips and remind users 15 minutes before."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.trip_plans.service import notify_overdue, send_reminders


async def check_trip_plans(ctx: dict[str, Any]) -> dict[str, int]:
    db = database_of(get_client())
    return {**await notify_overdue(db), **await send_reminders(db)}


JOBS = [check_trip_plans]
CRON_JOBS = [cron(check_trip_plans)]
