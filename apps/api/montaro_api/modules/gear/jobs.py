"""Daily job at 09:00 Romanian time: e-mail users about inventory items that are expiring."""

from datetime import datetime
from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.gear.expiry import ROMANIA, notify_expiring_gear

RUN_HOUR = 9


async def notify_expiring_gear_daily(
    ctx: dict[str, Any], *, now: datetime | None = None
) -> dict[str, int] | None:
    """Runs hourly (the worker clock is not tied to Romania) and acts only at 09:xx there."""
    local = (now or datetime.now(ROMANIA)).astimezone(ROMANIA)
    if local.hour != RUN_HOUR:
        return None
    return await notify_expiring_gear(database_of(get_client()), now=now)


JOBS = [notify_expiring_gear_daily]
CRON_JOBS = [cron(notify_expiring_gear_daily, minute=0)]
