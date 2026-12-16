"""What is left of the clubs (#1338, removed from the community in #1376).

A club was a `groups` document with `kind: "club"`. The routes, the forum and the events are gone;
the documents stay in the database. `groups.delete` still calls `hand_over_club` when the account
of a club's admin is deleted, so a club keeps an admin.
"""

import uuid
from datetime import UTC, datetime

from montaro_api.core.db import Database, Document
from montaro_api.modules.groups.schema import GROUP_MEMBERS, GROUPS


async def hand_over_club(db: Database, club: Document, leaving_id: uuid.UUID) -> bool:
    """When the admin's account is deleted: the oldest moderator, else the oldest member,
    becomes the admin and the club stays. False when nobody else is in the club."""
    others: Document = {"group_id": club["_id"], "user_id": {"$ne": leaving_id}}
    guide = await db[GROUP_MEMBERS].find_one({**others, "role": "guide"}, sort=[("joined_at", 1)])
    successor = guide or await db[GROUP_MEMBERS].find_one(others, sort=[("joined_at", 1)])
    if successor is None:
        return False
    await db[GROUP_MEMBERS].update_one({"_id": successor["_id"]}, {"$set": {"role": "organizer"}})
    await db[GROUPS].update_one(
        {"_id": club["_id"]},
        {"$set": {"organizer_id": successor["user_id"], "updated_at": datetime.now(UTC)}},
    )
    return True
