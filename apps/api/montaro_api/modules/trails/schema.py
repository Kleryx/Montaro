"""Indexes the trail list needs on the base `trails` collection.

They replace the SQL migration `trails_0001` (issue #37, ADR 0002): btree indexes on the
numeric filters become ascending indexes, and the GIN index on `marking` becomes an index on
the two marking fields the filters use.
"""

from pymongo import ASCENDING, IndexModel

INDEXES = {
    "trails": [
        IndexModel([("length_m", ASCENDING)], name="ix_trails_length_m"),
        IndexModel([("ascent_m", ASCENDING)], name="ix_trails_ascent_m"),
        IndexModel([("duration_s", ASCENDING)], name="ix_trails_duration_s"),
        IndexModel([("effort", ASCENDING)], name="ix_trails_effort"),
        IndexModel(
            [("marking.shape", ASCENDING), ("marking.color", ASCENDING)],
            name="ix_trails_marking",
        ),
        IndexModel(
            [("status", ASCENDING), ("activity", ASCENDING), ("name_normalized", ASCENDING)],
            name="ix_trails_list_relevance",
        ),
    ]
}
