"""The exits job: started at the first request or when the geometry changed."""

import uuid
from typing import Any

from arq import Retry

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.trail_exits.service import (
    RETRY_DELAY_S,
    RoutingFailedError,
    compute_and_store,
)


async def compute_trail_exits(ctx: dict[str, Any], trail_id: str) -> str:
    """Computes and stores the exits; routing unavailable means a retry after one hour."""
    try:
        return await compute_and_store(database_of(get_client()), uuid.UUID(trail_id))
    except RoutingFailedError as exc:
        raise Retry(defer=RETRY_DELAY_S) from exc


JOBS = [compute_trail_exits]
CRON_JOBS: list[Any] = []
