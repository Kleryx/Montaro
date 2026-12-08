"""Collections of the activity_matching module (the SQL migration `activity_matching_0001` of #171).

SQL -> MongoDB: the table `activity_matches(activity_id pk, trail_id null, coverage real,
computed_at)` becomes a collection whose `_id` is the activity id (the primary key), so an
activity has at most one row and the job finds the unprocessed ones with one `$lookup` on `_id`.
A row exists for every processed activity, also when no trail matched (`trail_id` is `null` and
`coverage` is the best one found, or 0), which is what makes each activity processed only once.
`user_id` is copied in so account deletion is one `delete_many` (`delete.py`). There is no
foreign key: a deleted activity leaves an orphan row that the job removes.
"""

from pymongo import ASCENDING, IndexModel

ACTIVITY_MATCHES = "activity_matches"

_UUID = {"bsonType": "binData"}
_RATIO = {"bsonType": ["int", "long", "double"], "minimum": 0, "maximum": 1}

VALIDATORS = {
    ACTIVITY_MATCHES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "trail_id", "coverage", "computed_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "trail_id": {"bsonType": ["binData", "null"]},
                "coverage": _RATIO,
                "track_share": _RATIO,
                "computed_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    ACTIVITY_MATCHES: [
        IndexModel([("user_id", ASCENDING)], name="ix_activity_matches_user"),
        IndexModel([("trail_id", ASCENDING)], name="ix_activity_matches_trail", sparse=True),
    ]
}
