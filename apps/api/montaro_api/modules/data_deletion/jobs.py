"""Daily job: delete the accounts whose 30-day grace period is over."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.data_deletion.service import run_due_deletions


async def delete_scheduled_accounts(ctx: dict[str, Any]) -> dict[str, int]:
    return await run_due_deletions(database_of(get_client()))


JOBS = [delete_scheduled_accounts]
CRON_JOBS = [cron(delete_scheduled_accounts, hour=3, minute=17)]
