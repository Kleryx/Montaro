"""Jobs of the integrations module: sync a connection and import one webhook activity."""

import uuid
from typing import Any

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.integrations import service


async def sync_connection(ctx: dict[str, Any], connection_id: str) -> dict[str, int]:
    return await service.sync_connection(database_of(get_client()), uuid.UUID(connection_id))


async def import_external_activity(
    ctx: dict[str, Any], connection_id: str, external_id: str
) -> str | None:
    return await service.import_external(
        database_of(get_client()), uuid.UUID(connection_id), external_id
    )


JOBS = [sync_connection, import_external_activity]
CRON_JOBS: list[Any] = []
