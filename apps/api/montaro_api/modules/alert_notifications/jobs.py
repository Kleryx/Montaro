"""Every 5 minutes: tell users about new official alerts on the trails they saved."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.alert_notifications.service import notify_new_alerts


async def notify_saved_trail_alerts(ctx: dict[str, Any]) -> dict[str, int]:
    return await notify_new_alerts(database_of(get_client()))


JOBS = [notify_saved_trail_alerts]
CRON_JOBS = [cron(notify_saved_trail_alerts, minute=set(range(0, 60, 5)))]
