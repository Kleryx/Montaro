"""Photo processing, started by `complete`."""

import uuid
from typing import Any

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.photos.service import process_photo


async def process_photo_job(ctx: dict[str, Any], photo_id: str) -> str:
    return await process_photo(database_of(get_client()), uuid.UUID(photo_id))


process_photo_job.__name__ = "process_photo"  # the name used by `enqueue`

JOBS = [process_photo_job]
CRON_JOBS: list[Any] = []
