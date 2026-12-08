"""Personal data export: the groups the user organizes, with their roll calls, and the user's
place in the groups of other people."""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.groups.schema import (
    GROUP_CHECKPOINTS,
    GROUP_MEMBERS,
    GROUP_ROLL_CALLS,
    GROUPS,
)


def _iso(value: datetime) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def _names(db: Database, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    return {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find({"_id": {"$in": list(user_ids)}}, {"display_name": 1})
    }


def _named(ids: list[uuid.UUID], names: dict[uuid.UUID, str]) -> list[dict[str, str]]:
    return [{"user_id": str(i), "display_name": names.get(i, "")} for i in ids]


async def _organized(db: Database, group: dict[str, Any]) -> dict[str, Any]:
    group_id = group["_id"]
    members = (
        await db[GROUP_MEMBERS]
        .find({"group_id": group_id})
        .sort([("joined_at", 1), ("_id", 1)])
        .to_list(None)
    )
    checkpoints = (
        await db[GROUP_CHECKPOINTS]
        .find({"group_id": group_id})
        .sort([("order", 1), ("_id", 1)])
        .to_list(None)
    )
    calls = (
        await db[GROUP_ROLL_CALLS]
        .find({"group_id": group_id})
        .sort([("taken_at", 1), ("_id", 1)])
        .to_list(None)
    )
    names = await _names(db, {x["user_id"] for x in members})
    return {
        "id": str(group_id),
        "name": group["name"],
        "start_at": _iso(group["start_at"]),
        "meeting_point": group["meeting_point"],
        "notes": group["notes"],
        "plan_id": str(group["plan_id"]) if group["plan_id"] else None,
        "trail_id": str(group["trail_id"]) if group["trail_id"] else None,
        "created_at": _iso(group["created_at"]),
        "members": [
            {
                "user_id": str(x["user_id"]),
                "display_name": names.get(x["user_id"], ""),
                "role": x["role"],
                "rsvp": x["rsvp"],
                "joined_at": _iso(x["joined_at"]),
            }
            for x in members
        ],
        "checkpoints": [
            {
                "id": str(c["_id"]),
                "name": c["name"],
                "lon": c["lon"],
                "lat": c["lat"],
                "order": c["order"],
            }
            for c in checkpoints
        ],
        "roll_calls": [
            {
                "id": str(c["_id"]),
                "checkpoint_id": str(c["checkpoint_id"]),
                "checkpoint_name": c["checkpoint_name"],
                "taken_at": _iso(c["taken_at"]),
                "present": _named(c["present_user_ids"], names),
                "absent": _named(c["absent_user_ids"], names),
            }
            for c in calls
        ],
    }


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    organized = (
        await db[GROUPS]
        .find({"organizer_id": user_id})
        .sort([("created_at", 1), ("_id", 1)])
        .to_list(None)
    )
    memberships = (
        await db[GROUP_MEMBERS]
        .find({"user_id": user_id, "role": {"$ne": "organizer"}})
        .sort([("joined_at", 1), ("_id", 1)])
        .to_list(None)
    )
    others = {
        g["_id"]: g
        for g in await db[GROUPS]
        .find({"_id": {"$in": [x["group_id"] for x in memberships]}}, {"name": 1, "start_at": 1})
        .to_list(None)
    }
    return {
        "organized_groups": [await _organized(db, g) for g in organized],
        "memberships": [
            {
                "group_id": str(x["group_id"]),
                "group_name": others[x["group_id"]]["name"],
                "start_at": _iso(others[x["group_id"]]["start_at"]),
                "role": x["role"],
                "rsvp": x["rsvp"],
                "joined_at": _iso(x["joined_at"]),
            }
            for x in memberships
            if x["group_id"] in others
        ],
    }
