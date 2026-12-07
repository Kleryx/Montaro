"""Every 10 minutes: read Expo receipts and remove tokens of devices that no longer exist."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.notifications.service import check_receipts


async def read_push_receipts(ctx: dict[str, Any]) -> dict[str, int]:
    return await check_receipts(database_of(get_client()))


JOBS = [read_push_receipts]
CRON_JOBS = [cron(read_push_receipts, minute={3, 13, 23, 33, 43, 53})]
