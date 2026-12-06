"""Test data factories. Geometries are small, valid GeoJSON shapes in the Romanian Carpathians."""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

# Around Bucegi (lon, lat).
TRAIL_GEOM = {
    "type": "MultiLineString",
    "coordinates": [[[25.4570, 45.4040], [25.4610, 45.4100], [25.4560, 45.4180]]],
}
POI_GEOM = {"type": "Point", "coordinates": [25.4567, 45.4458]}
AREA_GEOM = {
    "type": "MultiPolygon",
    "coordinates": [
        [[[25.40, 45.35], [25.55, 45.35], [25.55, 45.50], [25.40, 45.50], [25.40, 45.35]]]
    ],
}


def _suffix() -> str:
    return uuid.uuid4().hex[:8]


async def _insert(db: Database, collection: str, values: dict[str, Any]) -> Document:
    doc = m.new_document(collection, **values)
    await db[collection].insert_one(doc)
    return doc


async def user_factory(db: Database, **overrides: Any) -> Document:
    values: dict[str, Any] = {"email": f"user-{_suffix()}@exemplu.ro", "display_name": "Ana Pop"}
    return await _insert(db, m.USERS, {**values, **overrides})


async def trail_factory(db: Database, **overrides: Any) -> Document:
    suffix = _suffix()
    values: dict[str, Any] = {
        "slug": f"traseu-{suffix}",
        "osm_id": int(suffix, 16),
        "name": "Bușteni – Cabana Caraiman",
        "geom": TRAIL_GEOM,
        "length_m": 1900,
    }
    return await _insert(db, m.TRAILS, {**values, **overrides})


async def poi_factory(db: Database, **overrides: Any) -> Document:
    suffix = _suffix()
    values: dict[str, Any] = {
        "osm_type": "n",
        "osm_id": int(suffix, 16),
        "category": "peak",
        "name": "Vârful Omu",
        "ele_m": 2505,
        "geom": POI_GEOM,
    }
    return await _insert(db, m.POIS, {**values, **overrides})


async def area_factory(db: Database, **overrides: Any) -> Document:
    suffix = _suffix()
    values: dict[str, Any] = {
        "kind": "protected_area",
        "name": "Parcul Natural Bucegi",
        "osm_type": "r",
        "osm_id": int(suffix, 16),
        "geom": AREA_GEOM,
    }
    return await _insert(db, m.AREAS, {**values, **overrides})
