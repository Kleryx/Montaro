"""Thank you, hiker" (issue #1340): a gesture of appreciation for somebody who reported a problem
on a trail (a trail condition report or a marking report).

Reputation here is help, not performance: only thanks received are counted, never speed, altitude
or the number of peaks. There is no public list of "the most helpful": the number is shown only on
the profile of a person who turned it on (off by default), and only when the profile exists
(`member_opt_ins`). A report never shows how many thanks it has. Thanks cannot be given to your
own report, between blocked people or for a report a moderator hid.
"""

import uuid
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.community import partners_notifications as notices
from montaro_api.modules.community import safety, service
from montaro_api.modules.community.partners_schema import THANKS, THANKS_SETTINGS
from montaro_api.modules.community.partners_schemas import (
    ThanksMine,
    ThanksOfUser,
    ThanksState,
    ThanksStatus,
    ThanksStatusList,
)
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS
from montaro_api.modules.privacy.schema import MEMBER_OPT_INS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS

MAX_STATUS_IDS = 50


async def _report_author(db: Database, kind: str, report_id: uuid.UUID) -> uuid.UUID:
    """The author of a report that people may see, or 404."""
    if kind == "marking":
        marking = await db[MARKING_REPORTS].find_one(
            {"_id": report_id, "hidden": False, "status": {"$ne": "rejected"}}, {"user_id": 1}
        )
        if marking is None:
            raise AppError("not_found", 404, "Report not found.")
        return marking["user_id"]  # type: ignore[no-any-return]
    trail = await db[TRAIL_REPORTS].find_one({"_id": report_id, "status": "visible"}, {"author_id": 1})
    if trail is None:
        raise AppError("not_found", 404, "Report not found.")
    return trail["author_id"]  # type: ignore[no-any-return]


async def thank(db: Database, user_id: uuid.UUID, kind: str, report_id: uuid.UUID) -> ThanksState:
    await safety.check_new_thanks(db, user_id)
    author_id = await _report_author(db, kind, report_id)
    if author_id == user_id:
        raise AppError("cannot_thank_self", 422, "You cannot thank yourself.")
    if await safety.is_blocked_between(db, user_id, author_id):
        raise AppError("not_found", 404, "Report not found.")
    try:
        await db[THANKS].insert_one(
            {
                "_id": uuid.uuid4(),
                "report_id": report_id,
                "report_kind": kind,
                "from_user_id": user_id,
                "to_user_id": author_id,
                "created_at": service._now(),
            }
        )
    except DuplicateKeyError:
        return ThanksState(report_id=report_id, thanked=True)  # repeated request
    await notices.notify_thanks(db, user_id, author_id)
    return ThanksState(report_id=report_id, thanked=True)


async def unthank(db: Database, user_id: uuid.UUID, report_id: uuid.UUID) -> ThanksState:
    await db[THANKS].delete_one({"report_id": report_id, "from_user_id": user_id})
    return ThanksState(report_id=report_id, thanked=False)


async def statuses(
    db: Database, user_id: uuid.UUID, report_ids: list[uuid.UUID]
) -> ThanksStatusList:
    """For the reports on screen: which ones the caller thanked and which are their own."""
    ids = list(dict.fromkeys(report_ids))[:MAX_STATUS_IDS]
    thanked = set(await db[THANKS].distinct("report_id", {"from_user_id": user_id, "report_id": {"$in": ids}}))
    own = set(await db[TRAIL_REPORTS].distinct("_id", {"_id": {"$in": ids}, "author_id": user_id}))
    own |= set(await db[MARKING_REPORTS].distinct("_id", {"_id": {"$in": ids}, "user_id": user_id}))
    return ThanksStatusList(
        items=[ThanksStatus(report_id=i, thanked=i in thanked, own=i in own) for i in ids]
    )


async def _show(db: Database, user_id: uuid.UUID) -> bool:
    doc = await db[THANKS_SETTINGS].find_one({"_id": user_id})
    return bool(doc and doc["show_on_profile"])


async def mine(db: Database, user_id: uuid.UUID) -> ThanksMine:
    return ThanksMine(
        received=await db[THANKS].count_documents({"to_user_id": user_id}),
        show_on_profile=await _show(db, user_id),
    )


async def set_show(db: Database, user_id: uuid.UUID, show: bool) -> ThanksMine:
    await db[THANKS_SETTINGS].update_one(
        {"_id": user_id},
        {"$set": {"show_on_profile": show, "updated_at": service._now()}},
        upsert=True,
    )
    return await mine(db, user_id)


async def of_user(db: Database, viewer_id: uuid.UUID, target_id: uuid.UUID) -> ThanksOfUser:
    """The number of thanks of a person, only when they chose to show it. A person who does not
    have a public profile, or who blocked the viewer, reads as not found."""
    if target_id == viewer_id:
        return ThanksOfUser(user_id=target_id, count=await db[THANKS].count_documents({"to_user_id": target_id}))
    listed = await db[MEMBER_OPT_INS].find_one({"_id": target_id}, {"_id": 1})
    user = await db[m.USERS].find_one({"_id": target_id, "deleted_at": None}, {"_id": 1})
    if listed is None or user is None or await safety.is_blocked_between(db, viewer_id, target_id):
        raise AppError("not_found", 404, "User not found.")
    if not await _show(db, target_id):
        return ThanksOfUser(user_id=target_id, count=None)
    return ThanksOfUser(user_id=target_id, count=await db[THANKS].count_documents({"to_user_id": target_id}))


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    """The thanks the person gave and received, and their setting."""
    await db[THANKS].delete_many({"$or": [{"from_user_id": user_id}, {"to_user_id": user_id}]})
    await db[THANKS_SETTINGS].delete_one({"_id": user_id})


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The setting and the number of thanks received; the thanks given, as report ids only
    (who thanked the person is not part of their export)."""
    given: list[Document] = await db[THANKS].find({"from_user_id": user_id}).sort("created_at", 1).to_list(None)
    return {
        "thanks": {
            "received_count": await db[THANKS].count_documents({"to_user_id": user_id}),
            "show_on_profile": await _show(db, user_id),
            "given": [
                {
                    "report_kind": t["report_kind"],
                    "report_id": str(t["report_id"]),
                    "created_at": str(t["created_at"].isoformat().replace("+00:00", "Z")),
                }
                for t in given
            ],
        }
    }
