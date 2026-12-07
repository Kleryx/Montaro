"""Daily job at 09:00 Romanian time: tell users about saved trails retired from OSM."""

from datetime import datetime
from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.retired_notifications.service import ROMANIA, notify_retired_trails

RUN_HOUR = 9


async def notify_retired_trails_job(ctx: dict[str, Any]) -> dict[str, int]:
    return await notify_retired_trails(database_of(get_client()))


async def notify_retired_trails_daily(
    ctx: dict[str, Any], *, now: datetime | None = None
) -> dict[str, int] | None:
    """Runs hourly (the worker clock is not tied to Romania) and acts only at 09:xx there."""
    local = (now or datetime.now(ROMANIA)).astimezone(ROMANIA)
    if local.hour != RUN_HOUR:
        return None
    return await notify_retired_trails(database_of(get_client()), now=now)


JOBS = [notify_retired_trails_job, notify_retired_trails_daily]
CRON_JOBS = [cron(notify_retired_trails_daily, minute=0)]
