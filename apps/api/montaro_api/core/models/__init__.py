"""MongoDB collections of the base schema: names, allowed values and document helpers.

Validation rules and indexes are in `montaro_api.core.schema`. Documents use UUID `_id`s
(stored as BSON binary subtype 4), except the append-only logs, which use ObjectIds.
Geometries are GeoJSON in WGS 84 (lon, lat).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core.text import normalize

USERS = "users"
USER_ROLES = "user_roles"
AREAS = "areas"
TRAILS = "trails"
TRAIL_PROFILES = "trail_profiles"
TRAIL_WAYS = "trail_ways"
TRAIL_WAY_MEMBERS = "trail_way_members"
POIS = "pois"
TRAIL_POIS = "trail_pois"
TRAIL_AREAS = "trail_areas"
IMPORT_RUNS = "import_runs"
IMPORT_ISSUES = "import_issues"
TRAIL_OVERRIDES = "trail_overrides"
AUDIT_LOG = "audit_log"

USER_LOCALES = ("ro", "en")
USER_AVATARS = (
    "01-drumet", "02-varf", "03-indicator", "04-capra", "05-cabana", "06-padure", "07-alpinist",
    "08-floare", "09-cort", "10-telecabina", "11-lup", "12-vultur", "13-pietre", "14-rau",
    "15-poteca",
)  # fmt: skip
ROLES = ("moderator", "editor", "admin", "park_admin", "hut_keeper", "guide")
ROLE_SCOPES = ("area", "poi")
AREA_KINDS = ("county", "protected_area", "massif")
ACTIVITIES = ("hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata")
SAC_SCALES = ("T1", "T2", "T3", "T4", "T5", "T6")
POI_CATEGORIES = (
    "peak", "saddle", "alpine_hut", "wilderness_hut", "shelter", "camp_site", "spring",
    "drinking_water", "viewpoint", "waterfall", "cave_entrance", "lake", "parking",
    "bus_stop", "mountain_rescue", "picnic_site", "information", "guidepost",
    "place", "climbing_crag", "wayside_cross", "ruins", "mast", "weather_station",
    "barrier", "via_ferrata", "couloir", "sinkhole", "gorge",
)  # fmt: skip
IMPORT_KINDS = ("osm", "dem", "tiles", "routing")
IMPORT_STATUSES = ("running", "succeeded", "failed", "aborted")
ISSUE_SEVERITIES = ("info", "warning", "error")
OVERRIDE_FIELDS = (
    "name", "description", "from_name", "to_name", "direction_reversed", "hidden",
    "sac_scale_max", "website",
)  # fmt: skip

# Defaults the former SQL schema filled in; applied by `new_document`.
DEFAULTS: dict[str, dict[str, Any]] = {
    USERS: {"locale": "ro", "email_verified_at": None, "deleted_at": None, "banned_until": None},
    AREAS: {"source": "osm", "status": "active"},
    TRAILS: {
        "osm_type": "r",
        "activity": "hiking",
        "osm_direction_reversed": False,
        "direction_confidence": "unknown",
        "gap_count": 0,
        "gap_length_m": 0,
        "status": "active",
        "tags": {},
    },
    POIS: {"status": "active", "tags": {}},
    IMPORT_RUNS: {"status": "running", "stats": {}},
    TRAIL_OVERRIDES: {"status": "active"},
    TRAIL_PROFILES: {"sample_interval_m": 20},
    TRAIL_WAY_MEMBERS: {"role": "", "reversed": False},
}

# Collections whose documents carry created_at/updated_at.
TIMESTAMPED = frozenset({USERS, AREAS, TRAILS, POIS, TRAIL_OVERRIDES})
# Collections with a searchable `name` mirrored into `name_normalized`.
NORMALIZED_NAME = frozenset({AREAS, TRAILS, POIS})
# Collections keyed by something other than a generated UUID.
NATURAL_KEYS = frozenset({TRAIL_WAYS, TRAIL_PROFILES, AUDIT_LOG, IMPORT_ISSUES})


def now() -> datetime:
    return datetime.now(UTC)


def new_document(collection: str, **fields: Any) -> dict[str, Any]:
    """A document ready to insert: defaults, a UUID `_id`, timestamps and `name_normalized`."""
    doc: dict[str, Any] = {**DEFAULTS.get(collection, {}), **fields}
    if collection not in NATURAL_KEYS:
        doc.setdefault("_id", uuid.uuid4())
    stamp = now()
    if collection in TIMESTAMPED:
        doc.setdefault("created_at", stamp)
        doc.setdefault("updated_at", stamp)
    if collection == USER_ROLES:
        doc.setdefault("granted_at", stamp)
        doc.setdefault("scope_type", None)
        doc.setdefault("scope_id", None)
    if collection in (AUDIT_LOG, IMPORT_ISSUES):
        doc.setdefault("created_at", stamp)
    if collection == IMPORT_RUNS:
        doc.setdefault("started_at", stamp)
    if collection in NORMALIZED_NAME:
        doc["name_normalized"] = normalize(doc.get("name"))
    if collection == USERS and isinstance(doc.get("email"), str):
        doc["email_lower"] = doc["email"].lower()
    return doc


def touch(update: dict[str, Any]) -> dict[str, Any]:
    """Adds `updated_at` (and `name_normalized` when `name` changes) to a `$set` update."""
    changes = dict(update)
    changes["updated_at"] = now()
    if "name" in changes:
        changes["name_normalized"] = normalize(changes["name"])
    return changes


__all__ = [
    "ACTIVITIES",
    "AREAS",
    "AREA_KINDS",
    "AUDIT_LOG",
    "IMPORT_ISSUES",
    "IMPORT_KINDS",
    "IMPORT_RUNS",
    "IMPORT_STATUSES",
    "ISSUE_SEVERITIES",
    "OVERRIDE_FIELDS",
    "POIS",
    "POI_CATEGORIES",
    "ROLES",
    "ROLE_SCOPES",
    "SAC_SCALES",
    "TRAILS",
    "TRAIL_AREAS",
    "TRAIL_OVERRIDES",
    "TRAIL_POIS",
    "TRAIL_PROFILES",
    "TRAIL_WAYS",
    "TRAIL_WAY_MEMBERS",
    "USERS",
    "USER_AVATARS",
    "USER_LOCALES",
    "USER_ROLES",
    "new_document",
    "now",
    "touch",
]
