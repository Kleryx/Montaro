"""Daily job: H3 aggregation and deletion of old raw samples."""

from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.signal_coverage.service import aggregate


async def aggregate_signal_cells(ctx: dict[str, Any]) -> dict[str, int]:
    return await aggregate(database_of(get_client()))


JOBS = [aggregate_signal_cells]
CRON_JOBS = [cron(aggregate_signal_cells, hour=3, minute=23)]
