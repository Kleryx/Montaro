"""Collection of saved plans (the SQL migration `plans_0001` of issue #108).

SQL -> MongoDB: the table `plans` becomes one collection; `user_id -> users ON DELETE CASCADE`
is `delete.py`; `waypoints jsonb` and `stats jsonb` are embedded; `geometry LineStringZ` is a
GeoJSON LineString (2 or 3 values per position). There is no `2dsphere` index: plans are only
read by id or by owner, never by place, and the third (elevation) value of a position is not
accepted by every geospatial index.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

PLANS = "plans"
PLAN_SHARES = "plan_shares"
PROFILES = ("hiking", "mtb", "bicycle", "running")
VISIBILITIES = ("private", "link")
ACTIVITIES = (
    "hiking",
    "trekking",
    "via_ferrata",
    "mtb",
    "bicycle",
    "running",
    "nordic_walking",
    "ski_touring",
    "snowshoe",
    "photography",
)
CAMP_KINDS = ("tent", "refuge", "hut")

_UUID = {"bsonType": "binData"}
_NUMBER_OR_NULL = {"bsonType": ["int", "long", "null"]}

VALIDATORS = {
    PLANS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "user_id",
                "name",
                "description",
                "profile",
                "waypoints",
                "geometry",
                "stats",
                "visibility",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 120},
                "description": {"bsonType": ["string", "null"], "maxLength": 2000},
                "profile": {"enum": list(PROFILES)},
                "waypoints": {"bsonType": "array"},
                "geometry": {
                    "bsonType": "object",
                    "required": ["type", "coordinates"],
                    "properties": {
                        "type": {"enum": ["LineString"]},
                        "coordinates": {"bsonType": "array"},
                    },
                },
                "stats": {
                    "bsonType": "object",
                    "required": [
                        "length_m",
                        "ascent_m",
                        "descent_m",
                        "duration_s",
                        "min_ele_m",
                        "max_ele_m",
                    ],
                    "properties": {
                        "length_m": {"bsonType": ["int", "long"]},
                        "ascent_m": _NUMBER_OR_NULL,
                        "descent_m": _NUMBER_OR_NULL,
                        "duration_s": _NUMBER_OR_NULL,
                        "min_ele_m": _NUMBER_OR_NULL,
                        "max_ele_m": _NUMBER_OR_NULL,
                    },
                },
                # #1424. Optional: plans saved before do not have them, so nothing is migrated.
                "activity": {"enum": [*ACTIVITIES, None]},
                "trip": {
                    "bsonType": ["object", "null"],
                    "properties": {
                        "departure_at": {"bsonType": ["date", "null"]},
                        "return_at": {"bsonType": ["date", "null"]},
                        "notes": {"bsonType": "string", "maxLength": 2000},
                        "gear": {"bsonType": "array", "maxItems": 100},
                    },
                },
                "camps": {
                    "bsonType": "array",
                    "maxItems": 30,
                    "items": {
                        "bsonType": "object",
                        "required": ["lon", "lat", "kind"],
                        "properties": {"kind": {"enum": list(CAMP_KINDS)}},
                    },
                },
                # "public" is deliberately not allowed for plans.
                "visibility": {"enum": list(VISIBILITIES)},
                # Secret link (#1243): only the SHA-256 hash of the token is stored; the link
                # stops working at `expires_at` or when the owner revokes it (field removed).
                "share_link": {
                    "bsonType": ["object", "null"],
                    "required": ["token_hash", "created_at", "expires_at"],
                    "properties": {
                        "token_hash": _UUID,
                        "created_at": {"bsonType": "date"},
                        "expires_at": {"bsonType": "date"},
                    },
                },
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    # A plan shared with an account of the app (#1243). SQL -> MongoDB: a join table
    # `plan_shares(plan_id, recipient_id)` with two cascades (`delete.py`).
    PLAN_SHARES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "plan_id", "owner_id", "recipient_id", "created_at"],
            "properties": {
                "_id": _UUID,
                "plan_id": _UUID,
                "owner_id": _UUID,
                "recipient_id": _UUID,
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    PLANS: [
        IndexModel(
            [("user_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)],
            name="ix_plans_user_created_at",
        ),
        IndexModel(
            [("share_link.token_hash", ASCENDING)],
            name="uq_plans_share_link_token",
            unique=True,
            partialFilterExpression={"share_link.token_hash": {"$exists": True}},
        ),
    ],
    PLAN_SHARES: [
        IndexModel(
            [("plan_id", ASCENDING), ("recipient_id", ASCENDING)],
            name="uq_plan_shares_plan_recipient",
            unique=True,
        ),
        IndexModel(
            [("recipient_id", ASCENDING), ("created_at", DESCENDING)],
            name="ix_plan_shares_recipient",
        ),
        IndexModel([("owner_id", ASCENDING)], name="ix_plan_shares_owner"),
    ],
}
