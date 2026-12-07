"""The `trail_exits` collection (the SQL migration `trail_exits_0001` of issue #115, ADR 0002).

One document per trail (`_id` = `trail_id`): the hash of the geometry it was computed for, when it
was computed and the result. While the job runs `data` and `computed_at` are null; when routing
failed, `error` holds the code and status shown to the client.
"""

from pymongo import ASCENDING, IndexModel

TRAIL_EXITS = "trail_exits"

_UUID = {"bsonType": "binData"}

VALIDATORS = {
    TRAIL_EXITS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "trail_id", "geometry_hash", "computed_at", "data"],
            "properties": {
                "_id": _UUID,
                "trail_id": _UUID,
                "geometry_hash": {"bsonType": "string"},
                "requested_at": {"bsonType": ["date", "null"]},
                "computed_at": {"bsonType": ["date", "null"]},
                "data": {"bsonType": ["object", "null"]},
                "error": {"bsonType": ["object", "null"]},
            },
        }
    }
}

INDEXES = {
    TRAIL_EXITS: [IndexModel([("trail_id", ASCENDING)], name="uq_trail_exits_trail", unique=True)]
}
