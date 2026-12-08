"""Every 15 minutes: read the official warnings feed (does nothing without a configured URL)."""

import logging
from typing import Any

import httpx
from arq import cron

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.weather_warnings.service import TIMEOUT, sync_feed
from montaro_api.modules.weather_warnings.settings import get_weather_warnings_settings

log = logging.getLogger(__name__)


async def sync_weather_warnings(ctx: dict[str, Any]) -> dict[str, Any]:
    url = get_weather_warnings_settings().feed_url
    if not url:
        return {"status": "not_configured"}
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
            return await sync_feed(database_of(get_client()), client, url)
    except (httpx.HTTPError, ValueError) as error:
        log.warning("weather warnings feed failed: %s", error)
        return {"status": "failed", "error": type(error).__name__}


JOBS = [sync_weather_warnings]
CRON_JOBS = [cron(sync_weather_warnings, minute={0, 15, 30, 45})]
