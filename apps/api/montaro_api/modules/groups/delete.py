"""Account deletion: the groups the user organizes are deleted, and their members get an e-mail;
the user leaves the groups of other people (the former `ON DELETE CASCADE`).

The e-mails are sent after the data is gone and are best effort: a failed e-mail is logged and
does not stop the deletion, which must not depend on someone else's mailbox.
"""

import logging
import uuid

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.community.clubs import hand_over_club
from montaro_api.modules.groups.schema import GROUP_MEMBERS, GROUPS
from montaro_api.modules.groups.service import delete_group

logger = logging.getLogger(__name__)

SUBJECTS = {
    "ro": "Un grup din care făceai parte a fost șters",
    "en": "A group you were in has been deleted",
}


async def _notify(db: Database, user_ids: list[uuid.UUID], group_name: str) -> None:
    users = (
        await db[m.USERS]
        .find({"_id": {"$in": user_ids}, "deleted_at": None}, {"email": 1, "locale": 1})
        .to_list(None)
    )
    for user in users:
        locale = "en" if user.get("locale") == "en" else "ro"
        try:
            html, text = render_email("groups", "group_deleted", locale, {"group_name": group_name})
            await send_email(user["email"], SUBJECTS[locale], html, text)
        except AppError:
            logger.warning("group deletion e-mail not sent", extra={"user_id": str(user["_id"])})


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    for group in await db[GROUPS].find({"organizer_id": user_id}).to_list(None):
        if group.get("kind") == "club" and await hand_over_club(db, group, user_id):
            continue  # another person runs the club now (#1338)
        members = await db[GROUP_MEMBERS].distinct("user_id", {"group_id": group["_id"]})
        await delete_group(db, group["_id"])
        await _notify(db, [i for i in members if i != user_id], group["name"])
    for membership in await db[GROUP_MEMBERS].find({"user_id": user_id}).to_list(None):
        removed = await db[GROUP_MEMBERS].delete_one({"_id": membership["_id"]})
        if removed.deleted_count:
            await db[GROUPS].update_one(
                {"_id": membership["group_id"]}, {"$inc": {"member_count": -1}}
            )
