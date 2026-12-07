"""Collections of the mapconfig module.

`map_data_versions` replaces the SQL table of the same name (issue #35, ADR 0002): each document
marks a new version of the map data; clients use the latest one to invalidate their tile cache.
"""

from pymongo import DESCENDING, IndexModel

MAP_DATA_VERSIONS = "map_data_versions"

VALIDATORS = {
    MAP_DATA_VERSIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "version", "created_at"],
            "properties": {
                "version": {"bsonType": "date"},
                "created_at": {"bsonType": "date"},
            },
        }
    }
}

INDEXES = {
    MAP_DATA_VERSIONS: [
        IndexModel([("version", DESCENDING)], name="ix_map_data_versions_version"),
    ]
}
