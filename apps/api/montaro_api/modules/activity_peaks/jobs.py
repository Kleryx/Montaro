"""Every 10 minutes: find the peaks reached in activities that were not scanned yet."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.activity_peaks.service import scan_new_activities


async def scan_activity_peaks(ctx: dict[str, Any]) -> dict[str, int]:
    return await scan_new_activities(database_of(get_client()))


JOBS = [scan_activity_peaks]
CRON_JOBS = [cron(scan_activity_peaks, minute=set(range(0, 60, 10)))]
