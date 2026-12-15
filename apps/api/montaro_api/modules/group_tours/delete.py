"""Account deletion: the tours the user organizes are deleted with their chat; the user leaves
the tours of other people (a seat only counts down when it was confirmed) and their chat messages go (the former `ON DELETE CASCADE`)."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.group_tours.schema import (
    GROUP_TOUR_MESSAGES,
    GROUP_TOUR_PARTICIPANTS,
    GROUP_TOUR_REPORTS,
    GROUP_TOURS,
)
from montaro_api.modules.group_tours.service import delete_tour_data


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    for tour_id in await db[GROUP_TOURS].distinct("_id", {"organizer_id": user_id}):
        await delete_tour_data(db, tour_id)
    for seat in await db[GROUP_TOUR_PARTICIPANTS].find({"user_id": user_id}).to_list(None):
        removed = await db[GROUP_TOUR_PARTICIPANTS].delete_one({"_id": seat["_id"]})
        if removed.deleted_count and seat.get("status", "confirmed") == "confirmed":
            await db[GROUP_TOURS].update_one(
                {"_id": seat["tour_id"]}, {"$inc": {"participant_count": -1}}
            )
    await db[GROUP_TOUR_MESSAGES].delete_many({"user_id": user_id})
    await db[GROUP_TOUR_REPORTS].delete_many({"user_id": user_id})
