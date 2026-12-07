"""Hourly job: expire timed-out shares and delete old positions."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.live_share.service import cleanup


async def cleanup_live_shares(ctx: dict[str, Any]) -> dict[str, int]:
    return await cleanup(database_of(get_client()))


JOBS = [cleanup_live_shares]
CRON_JOBS = [cron(cleanup_live_shares, minute=7)]
