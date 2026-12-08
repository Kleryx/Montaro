"""Signal samples: consent, pseudonymized storage and the daily H3 aggregation.

Only aggregates leave this module: cells need at least `MIN_USERS` distinct users, so no
individual sample or small group is ever exposed. Raw samples keep a keyed hash of the user, not
the user id, and are deleted after 30 days or when the user withdraws consent.
"""

import hashlib
import hmac
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import h3  # type: ignore[import-untyped]
from pymongo import ReplaceOne

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.signal_coverage.schema import (
    SIGNAL_CELLS,
    SIGNAL_CONSENTS,
    SIGNAL_SAMPLES,
)
from montaro_api.modules.signal_coverage.schemas import SampleIn
from montaro_api.modules.signal_coverage.settings import get_signal_coverage_settings

H3_RESOLUTION = 8
MIN_USERS = 5
WINDOW = timedelta(days=180)
RAW_RETENTION = timedelta(days=30)
MAX_FUTURE = timedelta(minutes=1)
DATA_NETWORKS = frozenset({"3g", "4g", "5g"})


def user_hash(user_id: uuid.UUID) -> bytes | None:
    """Keyed hash of the user id; `None` when the secret is not configured."""
    secret = get_signal_coverage_settings().user_hash_secret
    if not secret:
        return None
    return hmac.new(secret.encode(), user_id.bytes, hashlib.sha256).digest()


def _require_hash(user_id: uuid.UUID) -> bytes:
    hashed = user_hash(user_id)
    if hashed is None:
        raise AppError("provider_not_configured", 503, "Signal sample storage is not configured.")
    return hashed


async def has_consent(db: Database, user_id: uuid.UUID) -> bool:
    doc = await db[SIGNAL_CONSENTS].find_one({"_id": user_id})
    return bool(doc and doc["enabled"])


async def set_consent(db: Database, user_id: uuid.UUID, enabled: bool) -> None:
    if enabled:
        _require_hash(user_id)
    await db[SIGNAL_CONSENTS].update_one(
        {"_id": user_id}, {"$set": {"enabled": enabled, "updated_at": m.now()}}, upsert=True
    )
    if not enabled:
        # Immediately, which is within the promised 24 hours.
        await delete_user_samples(db, user_id)


async def delete_user_samples(db: Database, user_id: uuid.UUID) -> None:
    hashed = user_hash(user_id)
    if hashed is not None:
        await db[SIGNAL_SAMPLES].delete_many({"user_hash": hashed})


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


async def add_samples(db: Database, user_id: uuid.UUID, samples: list[SampleIn]) -> None:
    if not await has_consent(db, user_id):
        raise AppError("consent_required", 403, "Signal sharing needs your consent.")
    hashed = _require_hash(user_id)
    now = m.now()
    documents = []
    for sample in samples:
        recorded = _utc(sample.recorded_at)
        if recorded > now + MAX_FUTURE or recorded < now - RAW_RETENTION:
            raise AppError(
                "invalid_recorded_at",
                422,
                "recorded_at must be within the last 30 days and not in the future.",
            )
        documents.append(
            {
                "_id": uuid.uuid4(),
                "user_hash": hashed,
                "recorded_at": recorded,
                "geom": {"type": "Point", "coordinates": [sample.lon, sample.lat]},
                "network_type": sample.network_type,
                "signal_level": sample.signal_level,
                "carrier": sample.carrier_mcc_mnc,
            }
        )
    await db[SIGNAL_SAMPLES].insert_many(documents)


def cell_polygon(cell: str) -> dict[str, Any]:
    ring = [[lng, lat] for lat, lng in h3.cell_to_boundary(cell)]
    return {"type": "Polygon", "coordinates": [[*ring, ring[0]]]}


async def aggregate(db: Database, now: datetime | None = None) -> dict[str, int]:
    """Rebuilds `signal_cells` from the samples of the last 180 days and drops raw samples older
    than 30 days. Cells with fewer than 5 distinct users are not stored."""
    now = now or m.now()
    totals: dict[str, list[int]] = {}
    users: dict[str, set[bytes]] = {}
    query = {"recorded_at": {"$gte": now - WINDOW, "$lte": now + MAX_FUTURE}}
    projection = {"user_hash": 1, "geom": 1, "network_type": 1}
    async for sample in db[SIGNAL_SAMPLES].find(query, projection):
        lon, lat = sample["geom"]["coordinates"]
        cell = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
        counts = totals.setdefault(cell, [0, 0])
        counts[0] += 1
        counts[1] += sample["network_type"] in DATA_NETWORKS
        users.setdefault(cell, set()).add(bytes(sample["user_hash"]))
    kept = [cell for cell in totals if len(users[cell]) >= MIN_USERS]
    operations = [
        ReplaceOne(
            {"_id": cell},
            {
                "_id": cell,
                "geom": cell_polygon(cell),
                "has_data_share": round(100 * totals[cell][1] / totals[cell][0], 1),
                "samples": totals[cell][0],
                "users": len(users[cell]),
                "updated_at": now,
            },
            upsert=True,
        )
        for cell in kept
    ]
    if operations:
        await db[SIGNAL_CELLS].bulk_write(operations, ordered=False)
    stale = await db[SIGNAL_CELLS].delete_many({"_id": {"$nin": kept}})
    old = await db[SIGNAL_SAMPLES].delete_many({"recorded_at": {"$lt": now - RAW_RETENTION}})
    return {
        "cells": len(kept),
        "cells_removed": stale.deleted_count,
        "samples_deleted": old.deleted_count,
    }
