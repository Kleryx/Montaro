"""Base MongoDB schema (ADR 0002): normalization, validators, unique and geo indexes, the
idempotent `ensure_schema` and the append-only audit log helpers.

The database tests need MongoDB from `make dev` (MONGODB_URL_TEST); skipped when unreachable.
"""

import uuid
from datetime import timedelta
from typing import Any

import pytest
from factories import (
    AREA_GEOM,
    POI_GEOM,
    TRAIL_GEOM,
    area_factory,
    poi_factory,
    trail_factory,
    user_factory,
)
from montaro_api.core import models as m
from montaro_api.core.audit import forget_actor, ip_prefix, purge_expired, record_audit
from montaro_api.core.db import Database
from montaro_api.core.schema import COLLECTIONS, INDEXES, ensure_schema
from montaro_api.core.text import normalize
from pymongo.errors import DuplicateKeyError, WriteError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Vârful Omu", "varful omu"),
        ("Ţarcu", "tarcu"),
        ("Piatra-Craiului", "piatra craiului"),
        ("Hargita-hegység", "hargita hegyseg"),
        ("  Șaua   Strunga!! ", "saua strunga"),
        (None, None),
    ],
)
def test_normalize(raw: str | None, expected: str | None) -> None:
    assert normalize(raw) == expected


def test_new_document_defaults() -> None:
    doc = m.new_document(m.TRAILS, slug="x", osm_id=1, name="Creasta Pietrei Craiului")
    assert isinstance(doc["_id"], uuid.UUID)
    assert doc["name_normalized"] == "creasta pietrei craiului"
    assert (doc["activity"], doc["direction_confidence"], doc["status"]) == (
        "hiking",
        "unknown",
        "active",
    )
    assert doc["created_at"] == doc["updated_at"]


def test_touch_sets_updated_at_and_normalized_name() -> None:
    changes = m.touch({"name": "Vârful Omu"})
    assert changes["name_normalized"] == "varful omu"
    assert "updated_at" in changes


def test_every_collection_has_a_validator_and_known_indexes() -> None:
    assert set(INDEXES) <= set(COLLECTIONS)
    assert len(COLLECTIONS) == 14


async def test_ensure_schema_is_idempotent(db: Database) -> None:
    assert await ensure_schema(db) == []
    names = set(await db.list_collection_names())
    assert set(COLLECTIONS) <= names
    indexes = await db[m.TRAILS].index_information()
    assert indexes["ix_trails_geom"]["key"] == [("geom", "2dsphere")]
    assert indexes["uq_trails_slug"]["unique"] is True


INVALID: list[tuple[str, dict[str, Any]]] = [
    (m.USERS, {"email": "a@b.ro", "display_name": "Ana", "locale": "de"}),
    (m.USERS, {"email": "c@b.ro", "display_name": "A"}),
    (
        m.TRAILS,
        {"slug": "x", "osm_id": 1, "geom": TRAIL_GEOM, "length_m": 10, "activity": "flying"},
    ),
    (m.TRAILS, {"slug": "y", "osm_id": 2, "geom": TRAIL_GEOM, "length_m": 10, "effort": 5}),
    (m.TRAILS, {"slug": "z", "osm_id": 3, "geom": TRAIL_GEOM, "length_m": -1}),
    (m.TRAILS, {"slug": "w", "osm_id": 4, "geom": POI_GEOM, "length_m": 10}),
    (m.POIS, {"category": "restaurant", "geom": POI_GEOM}),
    (m.AREAS, {"kind": "planet", "name": "X", "geom": AREA_GEOM}),
]


@pytest.mark.parametrize(("collection", "values"), INVALID)
async def test_validators_reject_invalid(
    db: Database, collection: str, values: dict[str, Any]
) -> None:
    with pytest.raises(WriteError):
        await db[collection].insert_one(m.new_document(collection, **values))


async def test_unique_indexes(db: Database) -> None:
    await user_factory(db, email="ana@exemplu.ro")
    with pytest.raises(DuplicateKeyError):
        await user_factory(db, email="ANA@exemplu.ro")
    trail = await trail_factory(db)
    with pytest.raises(DuplicateKeyError):
        await trail_factory(db, slug=trail["slug"])
    # POIs and areas without an OSM id do not collide with each other.
    await poi_factory(db, osm_type=None, osm_id=None)
    await poi_factory(db, osm_type=None, osm_id=None)
    await area_factory(db, osm_type=None, osm_id=None)
    await area_factory(db, osm_type=None, osm_id=None)


async def test_geo_query(db: Database) -> None:
    trail = await trail_factory(db)
    area = await area_factory(db)
    inside = await db[m.TRAILS].find_one(
        {"geom": {"$geoIntersects": {"$geometry": area["geom"]}}}, projection={"_id": 1}
    )
    assert inside == {"_id": trail["_id"]}


async def test_audit_log(db: Database) -> None:
    assert ip_prefix("192.168.10.77") == "192.168.10.0/24"
    user = await user_factory(db)
    entry = await record_audit(
        db, user["_id"], "trail.hide", "trail", "t1", None, {"hidden": True}, "10.1.2.3"
    )
    stored = await db[m.AUDIT_LOG].find_one({"_id": entry["_id"]})
    assert stored is not None
    assert (stored["actor_id"], stored["ip_prefix"]) == (user["_id"], "10.1.2.0/24")

    await forget_actor(db, user["_id"])
    stored = await db[m.AUDIT_LOG].find_one({"_id": entry["_id"]})
    assert stored is not None and stored["actor_id"] is None

    old = m.new_document(m.AUDIT_LOG, action="old", created_at=m.now() - timedelta(days=800))
    await db[m.AUDIT_LOG].insert_one(old)
    assert await purge_expired(db) == 1
    assert await db[m.AUDIT_LOG].count_documents({}) == 1
