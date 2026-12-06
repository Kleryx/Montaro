"""arq worker: jobs and cron jobs collected from every `modules/*/jobs.py`."""

from typing import Any

from arq.connections import RedisSettings

from montaro_api.core.config import get_settings
from montaro_api.core.logging import configure_logging
from montaro_api.core.registry import collect_jobs

configure_logging()


async def heartbeat(ctx: dict[str, Any]) -> str:
    """Built-in job so the worker always has at least one function."""
    return "ok"


_jobs, _cron_jobs = collect_jobs()


class WorkerSettings:
    functions = [heartbeat, *_jobs]
    cron_jobs = _cron_jobs
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
