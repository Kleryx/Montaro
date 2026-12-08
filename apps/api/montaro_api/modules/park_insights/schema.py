"""Collections of the park_insights module (the SQL migration `park_insights_0001` of #225).

SQL -> MongoDB:
- `aggregate_opt_ins(user_id pk, created_at)` becomes a collection whose `_id` is the user id
  (the primary key). A document exists only while the user has consented; turning the consent off
  deletes it. `delete.py` replaces the `ON DELETE CASCADE` on users.
- `park_insights_weekly(area_id, trail_id, week_start, visits, users)` becomes a collection with a
  unique index on the composite key. It holds only counts, never a user id, and only pairs with at
  least `MIN_USERS` distinct users, so it needs no per-user deletion.
"""

from pymongo import ASCENDING, IndexModel

AGGREGATE_OPT_INS = "aggregate_opt_ins"
PARK_INSIGHTS_WEEKLY = "park_insights_weekly"

# A trail-week is published only when at least this many distinct users went on it.
MIN_USERS = 10

_UUID = {"bsonType": "binData"}
_COUNT = {"bsonType": ["int", "long"], "minimum": 0}

VALIDATORS = {
    AGGREGATE_OPT_INS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "created_at"],
            "properties": {"_id": _UUID, "created_at": {"bsonType": "date"}},
        }
    },
    PARK_INSIGHTS_WEEKLY: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["area_id", "trail_id", "week_start", "visits", "users"],
            "properties": {
                "area_id": _UUID,
                "trail_id": _UUID,
                "week_start": {"bsonType": "date"},
                "visits": _COUNT,
                "users": {"bsonType": ["int", "long"], "minimum": MIN_USERS},
            },
        }
    },
}

INDEXES = {
    PARK_INSIGHTS_WEEKLY: [
        IndexModel(
            [("area_id", ASCENDING), ("trail_id", ASCENDING), ("week_start", ASCENDING)],
            name="uq_park_insights_weekly",
            unique=True,
        ),
        IndexModel([("week_start", ASCENDING)], name="ix_park_insights_weekly_week"),
    ]
}
