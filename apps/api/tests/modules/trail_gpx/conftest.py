"""GPX test data: a trail of two continuous parts (a gap between them) and its POIs."""

from typing import Any

from factories import trail_factory
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

PART_A = [[25.45, 45.40], [25.46, 45.40], [25.47, 45.40]]
PART_B = [[25.50, 45.41], [25.51, 45.41], [25.52, 45.41]]
GEOMETRY = {"type": "MultiLineString", "coordinates": [PART_A, PART_B]}


async def make_trail(db: Database, **fields: Any) -> Document:
    return await trail_factory(db, **fields)


async def make_profile(db: Database, trail: Document, **fields: Any) -> None:
    doc = {
        "_id": trail["_id"],
        "sample_interval_m": 20,
        "distances_m": [0.0, 100.0, 200.0, 300.0, 400.0, 500.0],
        "elevations_m": [1000.0, 1100.0, 1200.0, 1300.0, 1400.0, 1500.0],
        "parts": [{"start_index": 0, "end_index": 2}, {"start_index": 3, "end_index": 5}],
        **fields,
    }
    await db[m.TRAIL_PROFILES].insert_one(doc)
