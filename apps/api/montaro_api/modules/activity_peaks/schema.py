"""Collections of the activity_peaks module (the SQL migration `activity_peaks_0001` of #242).

SQL -> MongoDB: the table `activity_peaks(activity_id, poi_id, reached_at)` becomes a collection
with a unique index on `(activity_id, poi_id)`; `user_id` is copied in so that the personal map
is one indexed query and account deletion is one `delete_many` (`delete.py`). Which activities
were already scanned is kept in `activity_peak_scans` (`_id` = the activity id), so the job only
looks at new ones. There is no foreign key: when an activity is deleted, the job removes its
peaks and scan, and reads only count activities that still exist.
"""

from pymongo import ASCENDING, DESCENDING, IndexModel

ACTIVITY_PEAKS = "activity_peaks"
ACTIVITY_PEAK_SCANS = "activity_peak_scans"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    ACTIVITY_PEAKS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "activity_id", "user_id", "poi_id", "reached_at", "distance_m"],
            "properties": {
                "_id": _UUID,
                "activity_id": _UUID,
                "user_id": _UUID,
                "poi_id": _UUID,
                "reached_at": {"bsonType": "date"},
                "distance_m": {"bsonType": ["int", "long", "double"], "minimum": 0},
            },
        }
    },
    ACTIVITY_PEAK_SCANS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "scanned_at", "peaks"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "scanned_at": {"bsonType": "date"},
                "peaks": {"bsonType": ["int", "long"], "minimum": 0},
            },
        }
    },
}

INDEXES = {
    ACTIVITY_PEAKS: [
        IndexModel(
            [("activity_id", ASCENDING), ("poi_id", ASCENDING)],
            name="uq_activity_peaks",
            unique=True,
        ),
        IndexModel(
            [("user_id", ASCENDING), ("reached_at", DESCENDING)], name="ix_activity_peaks_user"
        ),
    ],
    ACTIVITY_PEAK_SCANS: [
        IndexModel([("user_id", ASCENDING)], name="ix_activity_peak_scans_user"),
    ],
}
