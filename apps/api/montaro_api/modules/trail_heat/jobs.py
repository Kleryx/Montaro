"""Every day at 04:15 UTC: rebuild the most walked trails layer from the consenting users."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.trail_heat.service import rebuild_layer


async def rebuild_trail_heat(ctx: dict[str, Any]) -> dict[str, int]:
    return await rebuild_layer(database_of(get_client()))


JOBS = [rebuild_trail_heat]
CRON_JOBS = [cron(rebuild_trail_heat, hour=4, minute=15)]
