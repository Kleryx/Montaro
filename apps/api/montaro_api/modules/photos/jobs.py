"""Photo processing, started by `complete`, and the daily cleanup of the media bucket."""

import uuid
from typing import Any

from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.photos.cleanup import run_cleanup
from montaro_api.modules.photos.service import process_photo


async def process_photo_job(ctx: dict[str, Any], photo_id: str) -> str:
    return await process_photo(database_of(get_client()), uuid.UUID(photo_id))


process_photo_job.__name__ = "process_photo"  # the name used by `enqueue`


async def cleanup_photos_daily(ctx: dict[str, Any]) -> dict[str, int]:
    """Deletes the files of rejected photos and orphans, and refreshes the storage report."""
    report = await run_cleanup(database_of(get_client()))
    return {
        "rejected_deleted": report.rejected_deleted,
        "orphan_photos_deleted": report.orphan_photos_deleted,
        "orphan_uploads_deleted": report.orphan_uploads_deleted,
    }


JOBS = [process_photo_job]
# Every night at 03:41 UTC (an off-peak minute, away from the other crons).
CRON_JOBS = [cron(cleanup_photos_daily, hour=3, minute=41)]
