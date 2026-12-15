"""Validation rules and indexes of the base schema; `ensure_schema` applies them (idempotent).

MongoDB replaces the former Alembic migrations (ADR 0002): each collection has a `$jsonSchema`
validator for the rules the SQL CHECK constraints enforced, and its indexes, including
`2dsphere` indexes on GeoJSON geometries. Modules add their own collections through
`COLLECTIONS` in `modules/<module>/schema.py`, collected by `collect_schemas`.
"""

from typing import Any

from pymongo import ASCENDING, GEOSPHERE, IndexModel
from pymongo.errors import CollectionInvalid

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.registry import collect_schemas

Schema = dict[str, Any]


def _enum(values: tuple[str, ...], nullable: bool = False) -> Schema:
    allowed: list[Any] = list(values)
    if nullable:
        allowed.append(None)
    return {"enum": allowed}


def _nullable(bson_type: str | list[str]) -> Schema:
    types = [bson_type] if isinstance(bson_type, str) else list(bson_type)
    return {"bsonType": [*types, "null"]}


def _geometry(kind: str) -> Schema:
    return {
        "bsonType": "object",
        "required": ["type", "coordinates"],
        "properties": {"type": {"enum": [kind]}, "coordinates": {"bsonType": "array"}},
    }


def _object(required: list[str], properties: Schema) -> Schema:
    return {"$jsonSchema": {"bsonType": "object", "required": required, "properties": properties}}


INT = ["int", "long"]
NUMBER = ["int", "long", "double", "decimal"]
UUID = "binData"

VALIDATORS: dict[str, Schema] = {
    m.USERS: _object(
        ["_id", "email", "email_lower", "display_name", "locale", "created_at", "updated_at"],
        {
            "_id": {"bsonType": UUID},
            "email": {"bsonType": "string"},
            "email_lower": {"bsonType": "string"},
            "display_name": {"bsonType": "string", "minLength": 2, "maxLength": 50},
            "locale": _enum(m.USER_LOCALES),
            "avatar": _enum(m.USER_AVATARS, nullable=True),
            "password_hash": _nullable("string"),
            "map_preferences": _nullable("object"),
        },
    ),
    m.USER_ROLES: _object(
        ["_id", "user_id", "role", "scope_type", "scope_id", "granted_at"],
        {
            "user_id": {"bsonType": UUID},
            "role": _enum(m.ROLES),
            "scope_type": _enum(m.ROLE_SCOPES, nullable=True),
            "scope_id": _nullable(UUID),
        },
    ),
    m.AREAS: _object(
        ["_id", "kind", "name", "geom", "source", "status"],
        {
            "kind": _enum(m.AREA_KINDS),
            "name": {"bsonType": "string"},
            "geom": _geometry("MultiPolygon"),
            "source": _enum(("osm", "editor")),
            "status": _enum(("active", "retired")),
        },
    ),
    m.TRAILS: _object(
        ["_id", "slug", "osm_type", "osm_id", "activity", "geom", "length_m", "status"],
        {
            "slug": {"bsonType": "string"},
            "osm_id": {"bsonType": INT},
            "activity": _enum(m.ACTIVITIES),
            "geom": _geometry("MultiLineString"),
            "start_point": {"oneOf": [_geometry("Point"), {"bsonType": "null"}]},
            "end_point": {"oneOf": [_geometry("Point"), {"bsonType": "null"}]},
            "length_m": {"bsonType": INT, "minimum": 0},
            "effort": {
                "oneOf": [{"bsonType": INT, "minimum": 1, "maximum": 4}, {"bsonType": "null"}]
            },
            "sac_scale_max": _enum(m.SAC_SCALES, nullable=True),
            "direction_confidence": _enum(("high", "low", "unknown")),
            "status": _enum(("active", "retired", "hidden")),
            "tags": {"bsonType": "object"},
        },
    ),
    m.TRAIL_PROFILES: _object(
        ["_id", "sample_interval_m"],
        {
            "_id": {"bsonType": UUID},
            "sample_interval_m": {"bsonType": INT},
            "distances_m": {"bsonType": ["array", "null"]},
            "elevations_m": {"bsonType": ["array", "null"]},
        },
    ),
    m.TRAIL_WAYS: _object(
        ["_id", "geom"],
        {"_id": {"bsonType": INT}, "geom": _geometry("LineString")},
    ),
    m.TRAIL_WAY_MEMBERS: _object(
        ["trail_id", "sequence", "way_id", "role", "reversed"],
        {
            "trail_id": {"bsonType": UUID},
            "sequence": {"bsonType": INT},
            "way_id": {"bsonType": INT},
            "reversed": {"bsonType": "bool"},
        },
    ),
    m.POIS: _object(
        ["_id", "category", "geom", "status", "tags"],
        {
            "category": _enum(m.POI_CATEGORIES),
            "geom": _geometry("Point"),
            "ele_m": _nullable(NUMBER),
            "status": _enum(("active", "retired")),
            "tags": {"bsonType": "object"},
        },
    ),
    m.TRAIL_POIS: _object(
        ["trail_id", "poi_id", "distance_along_m", "distance_from_trail_m"],
        {
            "trail_id": {"bsonType": UUID},
            "poi_id": {"bsonType": UUID},
            "distance_along_m": {"bsonType": INT},
            "distance_from_trail_m": {"bsonType": INT},
        },
    ),
    m.TRAIL_AREAS: _object(
        ["trail_id", "area_id"],
        {"trail_id": {"bsonType": UUID}, "area_id": {"bsonType": UUID}},
    ),
    m.IMPORT_RUNS: _object(
        ["_id", "kind", "status", "started_at", "stats"],
        {
            "kind": _enum(m.IMPORT_KINDS),
            "status": _enum(m.IMPORT_STATUSES),
            "stats": {"bsonType": "object"},
        },
    ),
    m.IMPORT_ISSUES: _object(
        ["run_id", "severity", "code", "created_at"],
        {
            "run_id": {"bsonType": UUID},
            "severity": _enum(m.ISSUE_SEVERITIES),
            "code": {"bsonType": "string"},
        },
    ),
    m.TRAIL_OVERRIDES: _object(
        ["_id", "trail_id", "field", "value", "reason", "status"],
        {
            "trail_id": {"bsonType": UUID},
            "field": _enum(m.OVERRIDE_FIELDS),
            "reason": {"bsonType": "string"},
            "status": _enum(("active", "needs_review")),
        },
    ),
    m.AUDIT_LOG: _object(
        ["action", "created_at"],
        {
            "actor_id": _nullable(UUID),
            "action": {"bsonType": "string"},
            "ip_prefix": _nullable("string"),
        },
    ),
}

# Uniqueness on OSM ids applies only to documents that have one.
_HAS_OSM_ID = {"osm_id": {"$type": "number"}}

INDEXES: dict[str, list[IndexModel]] = {
    m.USERS: [IndexModel([("email_lower", ASCENDING)], name="uq_users_email", unique=True)],
    m.USER_ROLES: [
        IndexModel(
            [
                ("user_id", ASCENDING),
                ("role", ASCENDING),
                ("scope_type", ASCENDING),
                ("scope_id", ASCENDING),
            ],
            name="uq_user_roles",
            unique=True,
        ),
    ],  # fmt: skip
    m.AREAS: [
        IndexModel([("geom", GEOSPHERE)], name="ix_areas_geom"),
        IndexModel([("name_normalized", ASCENDING)], name="ix_areas_name"),
        IndexModel(
            [("osm_type", ASCENDING), ("osm_id", ASCENDING)],
            name="uq_areas_osm",
            unique=True,
            partialFilterExpression=_HAS_OSM_ID,
        ),
    ],
    m.TRAILS: [
        IndexModel([("slug", ASCENDING)], name="uq_trails_slug", unique=True),
        IndexModel(
            [("osm_type", ASCENDING), ("osm_id", ASCENDING)], name="uq_trails_osm", unique=True
        ),
        IndexModel([("geom", GEOSPHERE)], name="ix_trails_geom"),
        IndexModel([("start_point", GEOSPHERE)], name="ix_trails_start_point", sparse=True),
        IndexModel([("name_normalized", ASCENDING)], name="ix_trails_name"),
        IndexModel([("status", ASCENDING)], name="ix_trails_status"),
        IndexModel([("parent_id", ASCENDING)], name="ix_trails_parent_id"),
        IndexModel([("activity", ASCENDING)], name="ix_trails_activity"),
    ],
    m.TRAIL_WAYS: [IndexModel([("geom", GEOSPHERE)], name="ix_trail_ways_geom")],
    m.TRAIL_WAY_MEMBERS: [
        IndexModel(
            [("trail_id", ASCENDING), ("sequence", ASCENDING)],
            name="uq_trail_way_members",
            unique=True,
        ),
        IndexModel([("way_id", ASCENDING)], name="ix_trail_way_members_way_id"),
    ],
    m.POIS: [
        IndexModel([("geom", GEOSPHERE)], name="ix_pois_geom"),
        IndexModel([("name_normalized", ASCENDING)], name="ix_pois_name"),
        IndexModel([("category", ASCENDING)], name="ix_pois_category"),
        IndexModel(
            [("osm_type", ASCENDING), ("osm_id", ASCENDING)],
            name="uq_pois_osm",
            unique=True,
            partialFilterExpression=_HAS_OSM_ID,
        ),
    ],
    m.TRAIL_POIS: [
        IndexModel(
            [("trail_id", ASCENDING), ("poi_id", ASCENDING)], name="uq_trail_pois", unique=True
        )
    ],
    m.TRAIL_AREAS: [
        IndexModel(
            [("trail_id", ASCENDING), ("area_id", ASCENDING)], name="uq_trail_areas", unique=True
        )
    ],
    m.IMPORT_ISSUES: [IndexModel([("run_id", ASCENDING)], name="ix_import_issues_run_id")],
    m.TRAIL_OVERRIDES: [
        IndexModel(
            [("trail_id", ASCENDING), ("field", ASCENDING)],
            name="uq_trail_overrides_field",
            unique=True,
        )
    ],
    m.AUDIT_LOG: [IndexModel([("created_at", ASCENDING)], name="ix_audit_log_created_at")],
}

COLLECTIONS = tuple(VALIDATORS)


def all_schemas() -> tuple[dict[str, Schema], dict[str, list[IndexModel]]]:
    """The base schema plus every module's `schema.py` (`VALIDATORS`, `INDEXES`)."""
    validators, indexes = dict(VALIDATORS), dict(INDEXES)
    for module, ext in collect_schemas():
        for name, validator in getattr(ext, "VALIDATORS", {}).items():
            if name in validators:
                raise ValueError(f"collection {name!r} declared twice (in {module})")
            validators[name] = validator
        for name, models in getattr(ext, "INDEXES", {}).items():
            indexes[name] = [*indexes.get(name, []), *models]
    return validators, indexes


async def ensure_schema(db: Database) -> list[str]:
    """Creates missing collections, updates validators and creates indexes. Safe to re-run."""
    validators, indexes_by_collection = all_schemas()
    existing = set(await db.list_collection_names())
    created = []
    for name, validator in validators.items():
        if name in existing:
            await db.command("collMod", name, validator=validator, validationLevel="strict")
        else:
            try:
                await db.create_collection(name, validator=validator, validationLevel="strict")
                created.append(name)
            except CollectionInvalid:  # created concurrently
                pass
        indexes = indexes_by_collection.get(name)
        if indexes:
            await db[name].create_indexes(indexes)
    return created
