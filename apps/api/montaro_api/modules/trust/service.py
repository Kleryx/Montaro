"""Trust levels and the stricter limits for new accounts.

A user is `new` while the account is under 7 days old or has fewer than 3 visible
contributions, `trusted` with at least 20 visible contributions and no moderation decision
against them in the last 90 days, and `regular` otherwise. Visible contributions are the user's
visible reviews, photos and trail reports.

A moderation decision against a user is a `hide` or `delete` decision taken in the window on
one of their reviews, photos or trail reports, or a suspension of the user recorded in the
audit log in the window.

Only `new` users get extra limits: a daily quota per action (rolling 24 hours, like the
existing limits of the reviews and trail reports modules) and no links in their texts.
`regular` and `trusted` users keep only the limits of each module.
"""

import re
import uuid
from datetime import datetime, timedelta
from typing import Literal

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.moderation.schema import MODERATION_ITEMS
from montaro_api.modules.photos.schema import PHOTO_UPLOADS, PHOTOS
from montaro_api.modules.reviews.schema import REVIEWS
from montaro_api.modules.trail_reports.schema import TRAIL_REPORTS

Level = Literal["new", "regular", "trusted"]
Action = Literal["review", "photo", "report"]

NEW_ACCOUNT_DAYS = 7
MIN_CONTRIBUTIONS = 3
TRUSTED_CONTRIBUTIONS = 20
CLEAN_RECORD_DAYS = 90
WINDOW = timedelta(days=1)
DAILY_LIMITS: dict[Action, int] = {"review": 3, "photo": 5, "report": 2}

LINK = re.compile(r"\bhttps?:|\bwww\.", re.IGNORECASE)

# (collection, author field, moderation target type) of each kind of contribution.
_CONTRIBUTIONS = ((REVIEWS, "user_id", "review"), (PHOTOS, "author_id", "photo"),
                  (TRAIL_REPORTS, "author_id", "report"))  # fmt: skip
# (collection, author field) counted by each action's daily quota. A photo counts when its
# upload is requested, so the quota cannot be passed by requesting uploads and not finishing.
_QUOTA_SOURCES: dict[Action, tuple[str, str]] = {
    "review": (REVIEWS, "user_id"),
    "photo": (PHOTO_UPLOADS, "user_id"),
    "report": (TRAIL_REPORTS, "author_id"),
}

_LIMIT_MESSAGES: dict[Action, dict[str, str]] = {
    "review": {
        "ro": "Conturile noi pot publica cel mult {n} recenzii pe zi. Încearcă din nou mâine.",
        "en": "New accounts can post at most {n} reviews a day. Try again tomorrow.",
    },
    "photo": {
        "ro": "Conturile noi pot încărca cel mult {n} fotografii pe zi. Încearcă din nou mâine.",
        "en": "New accounts can upload at most {n} photos a day. Try again tomorrow.",
    },
    "report": {
        "ro": "Conturile noi pot trimite cel mult {n} rapoarte pe zi. Încearcă din nou mâine.",
        "en": "New accounts can send at most {n} reports a day. Try again tomorrow.",
    },
}
_LINK_MESSAGES = {
    "ro": "Conturile noi nu pot publica linkuri. Scoate linkul și încearcă din nou.",
    "en": "New accounts cannot post links. Remove the link and try again.",
}


def classify(account_age: timedelta, contributions: int, decisions_against: int) -> Level:
    if account_age < timedelta(days=NEW_ACCOUNT_DAYS) or contributions < MIN_CONTRIBUTIONS:
        return "new"
    if contributions >= TRUSTED_CONTRIBUTIONS and decisions_against == 0:
        return "trusted"
    return "regular"


def has_link(text: str | None) -> bool:
    return bool(text) and LINK.search(text or "") is not None


async def count_contributions(db: Database, user_id: uuid.UUID) -> int:
    total = 0
    for collection, author, _ in _CONTRIBUTIONS:
        total += await db[collection].count_documents({author: user_id, "status": "visible"})
    return total


async def count_decisions_against(db: Database, user_id: uuid.UUID, since: datetime) -> int:
    targets: list[Document] = []
    for collection, author, target_type in _CONTRIBUTIONS:
        ids = await db[collection].distinct("_id", {author: user_id})
        if ids:
            targets.append({"target_type": target_type, "target_id": {"$in": ids}})
    decisions = 0
    if targets:
        decisions = await db[MODERATION_ITEMS].count_documents(
            {
                "status": "resolved",
                "decision": {"$in": ["hide", "delete"]},
                "resolved_at": {"$gte": since},
                "$or": targets,
            }
        )
    suspensions = await db[m.AUDIT_LOG].count_documents(
        {
            "action": {"$regex": "^moderation\\."},
            "after.banned_user_id": str(user_id),
            "created_at": {"$gte": since},
        }
    )
    return decisions + suspensions


async def user_level(db: Database, user_id: uuid.UUID, now: datetime | None = None) -> Level:
    now = now or m.now()
    user = await db[m.USERS].find_one({"_id": user_id}, {"created_at": 1})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    age = now - user["created_at"]
    contributions = await count_contributions(db, user_id)
    if age < timedelta(days=NEW_ACCOUNT_DAYS) or contributions < MIN_CONTRIBUTIONS:
        return "new"
    since = now - timedelta(days=CLEAN_RECORD_DAYS)
    decisions = (
        await count_decisions_against(db, user_id, since)
        if contributions >= TRUSTED_CONTRIBUTIONS
        else 0
    )
    return classify(age, contributions, decisions)


def _message(messages: dict[str, str], locale: str, **values: int) -> tuple[str, dict[str, str]]:
    both = {lang: text.format(**values) for lang, text in messages.items()}
    return both["en" if locale == "en" else "ro"], both


class TrustQuota:
    """What the dependency gives a route: the user's level and the checks for `new` users."""

    def __init__(
        self, db: Database, user_id: uuid.UUID, action: Action, level: Level, locale: str
    ) -> None:
        self.db = db
        self.user_id = user_id
        self.action = action
        self.level = level
        self.locale = locale

    def check_links(self, *texts: str | None) -> None:
        """`422 links_not_allowed` when a `new` user's text has a link."""
        if self.level != "new" or not any(has_link(t) for t in texts):
            return
        message, both = _message(_LINK_MESSAGES, self.locale)
        raise AppError("links_not_allowed", 422, message, {"level": "new", "messages": both})

    async def check_daily_limit(self, now: datetime | None = None) -> None:
        """`429 new_account_limit` when a `new` user already used the action's daily quota."""
        if self.level != "new":
            return
        now = now or m.now()
        limit = DAILY_LIMITS[self.action]
        collection, author = _QUOTA_SOURCES[self.action]
        window = {author: self.user_id, "created_at": {"$gt": now - WINDOW}}
        if await self.db[collection].count_documents(window) < limit:
            return
        oldest = await self.db[collection].find_one(window, sort=[("created_at", 1)])
        created = oldest["created_at"] if oldest else now
        retry = max(1, int((created + WINDOW - now).total_seconds()))
        message, both = _message(_LIMIT_MESSAGES[self.action], self.locale, n=limit)
        raise AppError(
            "new_account_limit", 429, message,
            {"level": "new", "action": self.action, "limit": limit, "retry_after_s": retry,
             "messages": both},
            headers={"Retry-After": str(retry)},
        )  # fmt: skip

    async def enforce(self, *texts: str | None, creating: bool = True) -> None:
        """Both checks; the daily quota only counts when something new is created."""
        self.check_links(*texts)
        if creating:
            await self.check_daily_limit()
