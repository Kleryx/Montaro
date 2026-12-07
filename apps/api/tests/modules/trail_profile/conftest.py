"""Profile test data: two continuous parts of 26 samples each, separated by a gap."""

from typing import Any

from factories import trail_factory
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

# Part A rises 2 m per sample (10 %), part B falls 4 m per sample (-20 %); the gap adds no
# distance beyond one sample step.
DISTANCES = [float(i * 20) for i in range(52)]
ELEVATIONS: list[float | None] = [1000.0 + 2 * i for i in range(26)] + [
    1100.0 - 4 * (i - 26) for i in range(26, 52)
]
PARTS = [{"start_index": 0, "end_index": 25}, {"start_index": 26, "end_index": 51}]


async def make_trail(db: Database, **fields: Any) -> Document:
    return await trail_factory(db, **fields)


async def make_profile(db: Database, trail: Document, **fields: Any) -> None:
    doc = {
        "_id": trail["_id"],
        "sample_interval_m": 20,
        "distances_m": DISTANCES,
        "elevations_m": ELEVATIONS,
        "parts": PARTS,
        **fields,
    }
    await db[m.TRAIL_PROFILES].insert_one(doc)
