"""Personal data export: the public tours the user organizes or joined, and their chat messages."""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.group_tours.schema import (
    GROUP_TOUR_MESSAGES,
    GROUP_TOUR_PARTICIPANTS,
    GROUP_TOURS,
)


def _iso(value: datetime) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    organized = await db[GROUP_TOURS].find({"organizer_id": user_id}).sort("created_at", 1).to_list(None)
    seats = await db[GROUP_TOUR_PARTICIPANTS].find({"user_id": user_id}).sort("joined_at", 1).to_list(None)
    titles = {
        t["_id"]: t
        for t in await db[GROUP_TOURS]
        .find({"_id": {"$in": [s["tour_id"] for s in seats]}}, {"title": 1, "start_at": 1})
        .to_list(None)
    }
    messages = await db[GROUP_TOUR_MESSAGES].find({"user_id": user_id}).sort("created_at", 1).to_list(None)
    return {
        "organized_tours": [
            {
                "tour_id": str(t["_id"]),
                "title": t["title"],
                "start_at": _iso(t["start_at"]),
                "status": t["status"],
                "capacity": t["capacity"],
                "participant_count": t["participant_count"],
            }
            for t in organized
        ],
        "joined_tours": [
            {
                "tour_id": str(s["tour_id"]),
                "title": titles[s["tour_id"]]["title"],
                "start_at": _iso(titles[s["tour_id"]]["start_at"]),
                "declared_level": s["level"],
                "status": s.get("status", "confirmed"),
                "joined_at": _iso(s["joined_at"]),
            }
            for s in seats
            if s["tour_id"] in titles
        ],
        "chat_messages": [
            {"tour_id": str(x["tour_id"]), "text": x["text"], "created_at": _iso(x["created_at"])}
            for x in messages
        ],
    }
