"""Collections of group tours (the SQL migration `groups_0001` of issue #144, ADR 0002).

SQL -> MongoDB: the tables `groups`, `group_members`, `group_invites`, `group_checkpoints` and
`group_roll_calls` become five collections; the foreign keys with `ON DELETE CASCADE` are done by
`service.delete_group` and `delete.py`; the unique key `(group_id, user_id)` is a unique index;
the checkpoint order and the present/absent lists are an integer and two arrays of UUIDs.
`groups.member_count` is a counter updated atomically, so that the limit of 50 members holds
when several people join at once.

Meeting points and checkpoints are plain `lon`/`lat` numbers, with no `2dsphere` index: they are
only ever read together with their group, never searched by place (and a group is private to its
members), so there is nothing for a geospatial index to answer.
"""

from datetime import timedelta

from pymongo import ASCENDING, IndexModel

GROUPS = "groups"
GROUP_MEMBERS = "group_members"
GROUP_INVITES = "group_invites"
GROUP_CHECKPOINTS = "group_checkpoints"
GROUP_ROLL_CALLS = "group_roll_calls"

ROLES = ("organizer", "guide", "member")
RSVPS = ("going", "maybe", "not_going")
MAX_MEMBERS = 50
# A club (#1338) has no tour limit; the limit of a tour is kept by `service.join`.
MAX_CLUB_MEMBERS = 2000
MAX_CHECKPOINTS = 20
INVITE_TTL = timedelta(days=7)
# An expired invite answers `410 invite_expired` for a while, then it is removed.
INVITE_KEEP = timedelta(days=30)

_UUID = {"bsonType": "binData"}
_NUMBER = {"bsonType": ["double", "int", "long"]}
_UUID_LIST = {"bsonType": "array", "items": _UUID}

VALIDATORS = {
    GROUPS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "organizer_id",
                "name",
                "plan_id",
                "trail_id",
                "start_at",
                "meeting_point",
                "notes",
                "member_count",
                "created_at",
                "updated_at",
            ],
            "properties": {
                "_id": _UUID,
                "organizer_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "plan_id": {"bsonType": ["binData", "null"]},
                "trail_id": {"bsonType": ["binData", "null"]},
                "start_at": {"bsonType": ["date", "null"]},  # null for a club (#1338)
                "meeting_point": {
                    "bsonType": ["object", "null"],
                    "required": ["lon", "lat", "label"],
                    "properties": {
                        "lon": _NUMBER,
                        "lat": _NUMBER,
                        "label": {"bsonType": ["string", "null"], "maxLength": 120},
                    },
                },
                "notes": {"bsonType": ["string", "null"], "maxLength": 2000},
                "member_count": {
                    "bsonType": ["int", "long"],
                    "minimum": 0,
                    "maximum": MAX_CLUB_MEMBERS,
                },
                "created_at": {"bsonType": "date"},
                "updated_at": {"bsonType": "date"},
            },
        }
    },
    GROUP_MEMBERS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "group_id", "user_id", "role", "rsvp", "joined_at"],
            "properties": {
                "_id": _UUID,
                "group_id": _UUID,
                "user_id": _UUID,
                "role": {"enum": list(ROLES)},
                "rsvp": {"enum": [*RSVPS, None]},
                "joined_at": {"bsonType": "date"},
            },
        }
    },
    GROUP_INVITES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "group_id", "created_by", "token_hash", "created_at", "expires_at"],
            "properties": {
                "_id": _UUID,
                "group_id": _UUID,
                "created_by": _UUID,
                "token_hash": _UUID,
                "created_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
            },
        }
    },
    GROUP_CHECKPOINTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "group_id", "name", "lon", "lat", "order"],
            "properties": {
                "_id": _UUID,
                "group_id": _UUID,
                "name": {"bsonType": "string", "minLength": 1, "maxLength": 80},
                "lon": _NUMBER,
                "lat": _NUMBER,
                "order": {"bsonType": ["int", "long"], "minimum": 0},
            },
        }
    },
    GROUP_ROLL_CALLS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": [
                "_id",
                "group_id",
                "checkpoint_id",
                "checkpoint_name",
                "taken_by",
                "taken_at",
                "present_user_ids",
                "absent_user_ids",
                "created_at",
            ],
            "properties": {
                "_id": _UUID,
                "group_id": _UUID,
                "checkpoint_id": _UUID,
                # The name when the call was taken: checkpoints can be replaced later.
                "checkpoint_name": {"bsonType": "string"},
                "taken_by": _UUID,
                "taken_at": {"bsonType": "date"},
                "present_user_ids": _UUID_LIST,
                "absent_user_ids": _UUID_LIST,
                "created_at": {"bsonType": "date"},
            },
        }
    },
}

INDEXES = {
    GROUPS: [
        IndexModel([("organizer_id", ASCENDING)], name="ix_groups_organizer"),
        IndexModel(
            [("kind", ASCENDING), ("club_type", ASCENDING), ("county_id", ASCENDING)],
            name="ix_groups_club_kind",
            sparse=True,
        ),
    ],
    GROUP_MEMBERS: [
        IndexModel(
            [("group_id", ASCENDING), ("user_id", ASCENDING)], name="uq_group_members", unique=True
        ),
        IndexModel([("user_id", ASCENDING)], name="ix_group_members_user"),
    ],
    GROUP_INVITES: [
        IndexModel([("token_hash", ASCENDING)], name="uq_group_invites_token", unique=True),
        IndexModel([("group_id", ASCENDING)], name="ix_group_invites_group"),
        IndexModel(
            [("expires_at", ASCENDING)],
            name="ttl_group_invites_expires",
            expireAfterSeconds=int(INVITE_KEEP.total_seconds()),
        ),
    ],
    GROUP_CHECKPOINTS: [
        IndexModel([("group_id", ASCENDING), ("order", ASCENDING)], name="ix_group_checkpoints")
    ],
    GROUP_ROLL_CALLS: [
        IndexModel(
            [("group_id", ASCENDING), ("taken_at", ASCENDING)], name="ix_group_roll_calls_group"
        )
    ],
}
