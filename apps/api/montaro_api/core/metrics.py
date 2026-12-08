"""Prometheus metrics: HTTP request metrics and operational gauges, exposed on `/metrics`.

`/metrics` is meant for the internal network only (Caddy answers 404 for it on the public
domains). Metrics carry route templates, methods and status classes, never user data. With
several uvicorn workers set `PROMETHEUS_MULTIPROC_DIR` so the counters are aggregated.
"""

import os
from typing import Any

from fastapi import Depends, FastAPI, Response
from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Gauge, generate_latest
from prometheus_client.multiprocess import MultiProcessCollector
from prometheus_fastapi_instrumentator import Instrumentator

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.logging import get_logger

METRICS_PATH = "/metrics"
FAILED_STATUSES = ("failed", "aborted")

log = get_logger("montaro.metrics")


async def collect_operational_gauges(db: Database) -> CollectorRegistry:
    """Gauges read from the database at scrape time, in a fresh registry.

    `montaro_db_up` is 0 when the database does not answer; the import gauges are then absent
    instead of invented.
    """
    registry = CollectorRegistry()
    db_up = Gauge("montaro_db_up", "1 if the API can reach MongoDB", registry=registry)
    failed = Gauge(
        "montaro_import_last_run_failed",
        "1 if the latest import run of this kind failed or was aborted",
        ["kind"],
        registry=registry,
    )
    started = Gauge(
        "montaro_import_last_run_timestamp_seconds",
        "Start time of the latest import run of this kind",
        ["kind"],
        registry=registry,
    )
    try:
        await db.command("ping")
        cursor = await db[m.IMPORT_RUNS].aggregate(
            [
                {"$sort": {"started_at": -1}},
                {
                    "$group": {
                        "_id": "$kind",
                        "status": {"$first": "$status"},
                        "started_at": {"$first": "$started_at"},
                    }
                },
            ]
        )
        latest: list[dict[str, Any]] = [doc async for doc in cursor]
    except Exception:  # noqa: BLE001 - any database failure means "database down"
        log.warning("metrics.db_unavailable")
        db_up.set(0)
        return registry
    db_up.set(1)
    for doc in latest:
        kind = str(doc["_id"])
        failed.labels(kind).set(1 if doc["status"] in FAILED_STATUSES else 0)
        if doc.get("started_at") is not None:
            started.labels(kind).set(doc["started_at"].timestamp())
    return registry


def install_metrics(app: FastAPI) -> None:
    """Instrument `app` and mount `GET /metrics`."""
    registry = CollectorRegistry()
    Instrumentator(excluded_handlers=[METRICS_PATH], registry=registry).instrument(app)

    @app.get(METRICS_PATH, include_in_schema=False)
    async def metrics(db: Database = Depends(get_db)) -> Response:  # noqa: B008
        if os.environ.get("PROMETHEUS_MULTIPROC_DIR"):
            http_registry = CollectorRegistry()
            MultiProcessCollector(http_registry)  # type: ignore[no-untyped-call]
        else:
            http_registry = registry
        body = generate_latest(http_registry) + generate_latest(
            await collect_operational_gauges(db)
        )
        return Response(body, media_type=CONTENT_TYPE_LATEST)
