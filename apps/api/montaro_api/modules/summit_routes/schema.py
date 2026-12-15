"""The `summit_routes` collection: ascents to a peak made of consecutive marked trails.

A pipeline (`montaro-pipelines dem summit-routes`) proposes them from the OSM ways of active
marked trails and the Copernicus DEM. Nothing is public until an editor approves it; a proposal
whose geometry changes at the next run goes back to `proposed`.
"""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

SUMMIT_ROUTES = "summit_routes"

_UUID = {"bsonType": "binData"}
_NUM = {"bsonType": ["int", "long", "double"]}
_NUM_OR_NULL = {"bsonType": ["int", "long", "double", "null"]}

VALIDATORS = {
    SUMMIT_ROUTES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id", "peak_id", "start", "geom", "length_m", "legs", "status", "geometry_hash",
            ],
            "properties": {
                "_id": _UUID,
                "peak_id": _UUID,
                "peak_name": {"bsonType": ["string", "null"]},
                "peak_ele_m": _NUM_OR_NULL,
                "start": {
                    "bsonType": "object",
                    "required": ["kind", "key", "point"],
                    "properties": {
                        "kind": {"enum": ["hut", "trailhead"]},
                        "key": {"bsonType": "string"},
                        "poi_id": {"bsonType": ["binData", "null"]},
                        "name": {"bsonType": ["string", "null"]},
                        "point": {"bsonType": "object"},
                    },
                },
                "geom": {"bsonType": "object"},
                "length_m": _NUM,
                "ascent_m": _NUM_OR_NULL,
                "descent_m": _NUM_OR_NULL,
                "duration_s": _NUM_OR_NULL,
                "duration_down_s": _NUM_OR_NULL,
                "max_sac": {"bsonType": ["string", "null"]},
                "legs": {"bsonType": "array"},
                "profile": {"bsonType": ["object", "null"]},
                "geometry_hash": {"bsonType": "string"},
                "status": {"enum": ["proposed", "approved", "rejected"]},
                "review_note": {"bsonType": ["string", "null"]},
                "reviewed_by": {"bsonType": ["binData", "null"]},
                "reviewed_at": {"bsonType": ["date", "null"]},
                "generated_at": {"bsonType": "date"},
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    SUMMIT_ROUTES: [
        IndexModel([("peak_id", ASCENDING), ("start.key", ASCENDING)], name="uq_summit_routes_start", unique=True),
        IndexModel([("status", ASCENDING), ("peak_name", ASCENDING)], name="ix_summit_routes_status"),
        IndexModel([("geom", GEOSPHERE)], name="ix_summit_routes_geom"),
    ]
}
