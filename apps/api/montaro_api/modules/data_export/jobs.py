"""Building archives (from the queue) and the daily cleanup of expired ones."""

import uuid
from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.data_export import service


async def build_export_job(ctx: dict[str, Any], export_id: str) -> str:
    return await service.build_export(database_of(get_client()), uuid.UUID(export_id))


build_export_job.__name__ = "build_data_export"  # the name used by `enqueue`


async def cleanup_exports_job(ctx: dict[str, Any]) -> int:
    return await service.cleanup_expired(database_of(get_client()))


cleanup_exports_job.__name__ = "cleanup_data_exports"

JOBS = [build_export_job, cleanup_exports_job]
CRON_JOBS = [cron(cleanup_exports_job, hour=3, minute=17)]
