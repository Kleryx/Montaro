"""Community safety (issue #1341): rules, blocks, mutes, spam filter, rate limits.

Nothing here deletes content on its own. The spam filter and the rate limits only refuse a new
post or comment, with an explicit error the client shows; what already exists is touched only by
a moderator (`moderation.py`, the moderation queue).

Minimum age: the privacy policy does not name an age yet (`docs/legal/terms.*.md` still has a
placeholder), so no number is hard-coded here. Accepting the rules records that the person
confirmed they meet the minimum age of the policy; the number belongs in the policy text.
"""

import re
import uuid
from datetime import datetime, timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams
from montaro_api.modules.auth.service import ban_error, is_banned
from montaro_api.modules.community.friends_schema import FRIENDSHIPS, MAX_PENDING_SENT, pair_key
from montaro_api.modules.community.messages_schema import MESSAGES
from montaro_api.modules.community.safety_schema import (
    BLOCKS,
    MUTE_SCOPES,
    MUTES,
    RULE_ACCEPTANCES,
)
from montaro_api.modules.community.clubs_schema import TOPIC_COMMENTS, TOPICS
from montaro_api.modules.community.partners_schema import (
    THANKS,
    TOUR_JOURNAL,
    TOUR_POSTS,
    TOUR_REQUESTS,
)
from montaro_api.modules.community.schema import COMMENTS, FOLLOWS, POSTS
from montaro_api.modules.groups.schema import GROUPS

# Raise this when the rules text changes in a way people must accept again.
RULES_VERSION = 1

POSTS_PER_HOUR = 10
POSTS_PER_DAY = 30
COMMENTS_PER_MINUTE = 5
COMMENTS_PER_DAY = 200
MESSAGES_PER_MINUTE = 20
MESSAGES_PER_DAY = 1000
TOURS_PER_DAY = 5
JOIN_REQUESTS_PER_DAY = 20
NOTES_PER_DAY = 50
THANKS_PER_DAY = 40
FRIEND_REQUESTS_PER_HOUR = 10
FRIEND_REQUESTS_PER_DAY = 30
MAX_LINKS = 2
MAX_CHAR_RUN = 15
DUPLICATE_WINDOW = timedelta(hours=24)

_LINK = re.compile(r"(https?://|www\.)\S+", re.IGNORECASE)
_SPACES = re.compile(r"\s+")


def _now() -> datetime:
    return m.now()


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


# --- rules ------------------------------------------------------------------------------------


async def get_acceptance(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    doc = await db[RULE_ACCEPTANCES].find_one({"_id": user_id})
    accepted = doc is not None and doc["version"] >= RULES_VERSION
    return {
        "version": RULES_VERSION,
        "accepted": accepted,
        "accepted_version": doc["version"] if doc else None,
        "accepted_at": doc["accepted_at"] if doc else None,
    }


async def accept_rules(
    db: Database, user_id: uuid.UUID, version: int, age_confirmed: bool
) -> dict[str, Any]:
    if version != RULES_VERSION:
        raise _invalid("version", "outdated")
    if not age_confirmed:
        raise _invalid("age_confirmed", "required")
    await db[RULE_ACCEPTANCES].update_one(
        {"_id": user_id},
        {"$set": {"version": version, "age_confirmed": True, "accepted_at": _now()}},
        upsert=True,
    )
    return await get_acceptance(db, user_id)


async def require_rules_accepted(db: Database, user_id: uuid.UUID) -> None:
    state = await get_acceptance(db, user_id)
    if not state["accepted"]:
        raise AppError(
            "rules_not_accepted", 403, "Accept the community rules first.",
            {"version": RULES_VERSION},
        )  # fmt: skip


async def require_not_suspended(db: Database, user_id: uuid.UUID) -> None:
    """A suspended person (a moderator's decision) cannot post, comment, react or follow until
    the suspension ends, even with a session that was opened earlier."""
    user = await db[m.USERS].find_one({"_id": user_id}, {"banned_until": 1})
    if user is not None and is_banned(user):
        raise ban_error(user)


async def require_may_post(db: Database, user_id: uuid.UUID) -> None:
    """To post or comment: not suspended, and the community rules accepted."""
    await require_not_suspended(db, user_id)
    await require_rules_accepted(db, user_id)


# --- spam filter and rate limits ---------------------------------------------------------------


def _normal(text: str) -> str:
    return _SPACES.sub(" ", text).strip().casefold()


def _has_char_run(text: str) -> bool:
    run = 1
    for before, char in zip(text, text[1:], strict=False):
        run = run + 1 if char == before and not char.isspace() else 1
        if run >= MAX_CHAR_RUN:
            return True
    return False


async def _check_spam(db: Database, user_id: uuid.UUID, text: str) -> None:
    """Basic checks on the text of a new post or comment. A refusal is explicit and nothing is
    stored; the person can edit the text and send it again."""
    if not text:
        return
    if len(_LINK.findall(text)) > MAX_LINKS:
        raise _invalid("text", "too_many_links")
    if _has_char_run(text):
        raise _invalid("text", "repeated_characters")
    since = _now() - DUPLICATE_WINDOW
    wanted = _normal(text)
    for collection in (POSTS, COMMENTS):
        recent = db[collection].find(
            {"author_id": user_id, "created_at": {"$gte": since}}, {"text": 1}
        ).sort("created_at", -1).limit(10)
        async for doc in recent:
            if _normal(doc["text"]) == wanted:
                raise _invalid("text", "duplicate")


async def _check_rate(
    db: Database,
    collection: str,
    user_id: uuid.UUID,
    window: timedelta,
    limit: int,
    field: str = "author_id",
) -> None:
    since = _now() - window
    count = await db[collection].count_documents(
        {field: user_id, "created_at": {"$gte": since}}, limit=limit
    )
    if count >= limit:
        raise AppError(
            "rate_limited", 429, "Too many requests.",
            headers={"Retry-After": str(int(window.total_seconds()))},
        )  # fmt: skip


async def check_new_post(db: Database, user_id: uuid.UUID, text: str) -> None:
    await require_may_post(db, user_id)
    await _check_rate(db, POSTS, user_id, timedelta(hours=1), POSTS_PER_HOUR)
    await _check_rate(db, POSTS, user_id, timedelta(days=1), POSTS_PER_DAY)
    await _check_spam(db, user_id, text)


async def check_new_comment(db: Database, user_id: uuid.UUID, text: str) -> None:
    await require_may_post(db, user_id)
    await _check_rate(db, COMMENTS, user_id, timedelta(minutes=1), COMMENTS_PER_MINUTE)
    await _check_rate(db, COMMENTS, user_id, timedelta(days=1), COMMENTS_PER_DAY)
    await _check_spam(db, user_id, text)


TOPICS_PER_HOUR = 5
TOPICS_PER_DAY = 15
CLUBS_PER_DAY = 3


async def check_new_topic(db: Database, user_id: uuid.UUID, text: str) -> None:
    """A forum topic of a club (#1338): the rules and suspension of posts, its own limits, and
    the same spam checks."""
    await require_may_post(db, user_id)
    await _check_rate(db, TOPICS, user_id, timedelta(hours=1), TOPICS_PER_HOUR)
    await _check_rate(db, TOPICS, user_id, timedelta(days=1), TOPICS_PER_DAY)
    await _check_spam(db, user_id, text)


async def check_new_topic_comment(db: Database, user_id: uuid.UUID, text: str) -> None:
    """A comment in a forum topic of a club (#1338): the limits of comments."""
    await require_may_post(db, user_id)
    await _check_rate(db, TOPIC_COMMENTS, user_id, timedelta(minutes=1), COMMENTS_PER_MINUTE)
    await _check_rate(db, TOPIC_COMMENTS, user_id, timedelta(days=1), COMMENTS_PER_DAY)
    await _check_spam(db, user_id, text)


async def check_new_club(db: Database, user_id: uuid.UUID) -> None:
    """Creating a club: the rules accepted, not suspended, and a limit per day."""
    await require_may_post(db, user_id)
    since = _now() - timedelta(days=1)
    count = await db[GROUPS].count_documents(
        {"kind": "club", "organizer_id": user_id, "created_at": {"$gte": since}},
        limit=CLUBS_PER_DAY,
    )
    if count >= CLUBS_PER_DAY:
        raise AppError(
            "rate_limited", 429, "Too many requests.",
            headers={"Retry-After": str(86400)},
        )  # fmt: skip


async def check_new_message(db: Database, user_id: uuid.UUID, text: str) -> None:
    """To write in a chat: the same rules and suspension as for posts, a limit per minute and per
    day, and the link and repeated-character checks. A message may repeat an earlier one ("ok"),
    so the duplicate check of posts does not apply."""
    await require_may_post(db, user_id)
    await _check_rate(db, MESSAGES, user_id, timedelta(minutes=1), MESSAGES_PER_MINUTE)
    await _check_rate(db, MESSAGES, user_id, timedelta(days=1), MESSAGES_PER_DAY)
    if len(_LINK.findall(text)) > MAX_LINKS:
        raise _invalid("text", "too_many_links")
    if _has_char_run(text):
        raise _invalid("text", "repeated_characters")


async def check_new_friend_request(db: Database, user_id: uuid.UUID) -> None:
    """A friend request (#1374): the rules accepted, not suspended, a limit per hour and per day
    on the requests that exist, and a cap on the requests waiting for an answer."""
    await require_may_post(db, user_id)
    await _check_rate(
        db, FRIENDSHIPS, user_id, timedelta(hours=1), FRIEND_REQUESTS_PER_HOUR, "requester_id"
    )
    await _check_rate(
        db, FRIENDSHIPS, user_id, timedelta(days=1), FRIEND_REQUESTS_PER_DAY, "requester_id"
    )
    waiting = await db[FRIENDSHIPS].count_documents(
        {"requester_id": user_id, "status": "pending"}, limit=MAX_PENDING_SENT
    )
    if waiting >= MAX_PENDING_SENT:
        raise AppError(
            "too_many_pending_requests", 429, "Too many friend requests are waiting for an answer."
        )  # fmt: skip


def check_text_shape(text: str) -> None:
    """The link and repeated-character checks, for texts that may repeat (requests, notes)."""
    if len(_LINK.findall(text)) > MAX_LINKS:
        raise _invalid("text", "too_many_links")
    if _has_char_run(text):
        raise _invalid("text", "repeated_characters")


async def check_new_tour(db: Database, user_id: uuid.UUID, text: str) -> None:
    """To announce a tour (#1340): the rules accepted, not suspended, a daily limit."""
    await require_may_post(db, user_id)
    await _check_rate(db, TOUR_POSTS, user_id, timedelta(days=1), TOURS_PER_DAY)
    check_text_shape(text)


async def check_new_join_request(db: Database, user_id: uuid.UUID, text: str) -> None:
    await require_may_post(db, user_id)
    await _check_rate(
        db, TOUR_REQUESTS, user_id, timedelta(days=1), JOIN_REQUESTS_PER_DAY, field="user_id"
    )
    check_text_shape(text)


async def check_new_note(db: Database, user_id: uuid.UUID, text: str) -> None:
    await require_may_post(db, user_id)
    await _check_rate(db, TOUR_JOURNAL, user_id, timedelta(days=1), NOTES_PER_DAY)
    check_text_shape(text)


async def check_new_thanks(db: Database, user_id: uuid.UUID) -> None:
    await require_may_post(db, user_id)
    await _check_rate(
        db, THANKS, user_id, timedelta(days=1), THANKS_PER_DAY, field="from_user_id"
    )


# --- blocks -----------------------------------------------------------------------------------


async def blocked_between(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    """People the person blocked and people who blocked the person: neither side sees or
    reaches the other."""
    mine = await db[BLOCKS].distinct("blocked_id", {"blocker_id": user_id})
    theirs = await db[BLOCKS].distinct("blocker_id", {"blocked_id": user_id})
    return list({*mine, *theirs})


async def is_blocked_between(db: Database, a: uuid.UUID, b: uuid.UUID) -> bool:
    if a == b:
        return False
    found = await db[BLOCKS].find_one(
        {"$or": [{"blocker_id": a, "blocked_id": b}, {"blocker_id": b, "blocked_id": a}]},
        {"_id": 1},
    )
    return found is not None


async def block(db: Database, user_id: uuid.UUID, target_id: uuid.UUID) -> dict[str, Any]:
    if target_id == user_id:
        raise AppError("cannot_block_self", 422, "You cannot block yourself.")
    target = await db[m.USERS].find_one({"_id": target_id, "deleted_at": None}, {"_id": 1})
    if target is None:
        raise AppError("not_found", 404, "User not found.")
    try:
        await db[BLOCKS].insert_one(
            {
                "_id": uuid.uuid4(),
                "blocker_id": user_id,
                "blocked_id": target_id,
                "created_at": _now(),
            }
        )
    except DuplicateKeyError:
        pass  # repeated request
    # Following ends both ways; nothing else of the other person is deleted.
    await db[FOLLOWS].delete_many(
        {
            "$or": [
                {"follower_id": user_id, "followee_id": target_id},
                {"follower_id": target_id, "followee_id": user_id},
            ]
        }
    )
    # A friendship, or a request in either direction, ends too (#1374).
    await db[FRIENDSHIPS].delete_many({"pair_key": pair_key(user_id, target_id)})
    return {"user_id": target_id, "blocked": True}


async def unblock(db: Database, user_id: uuid.UUID, target_id: uuid.UUID) -> dict[str, Any]:
    await db[BLOCKS].delete_one({"blocker_id": user_id, "blocked_id": target_id})
    return {"user_id": target_id, "blocked": False}


async def list_blocks(db: Database, user_id: uuid.UUID, page: PageParams) -> dict[str, Any]:
    """The people the caller blocked (not the people who blocked the caller)."""
    rows = [d async for d in db[BLOCKS].find({"blocker_id": user_id}).sort("created_at", -1)]
    ids = [d["blocked_id"] for d in rows]
    users = {u["_id"]: u async for u in db[m.USERS].find({"_id": {"$in": ids}})}
    items = [
        {
            "user": {
                "id": d["blocked_id"],
                "display_name": users[d["blocked_id"]]["display_name"]
                if d["blocked_id"] in users
                else "",
                "avatar": (users.get(d["blocked_id"]) or {}).get("avatar"),
            },
            "since": d["created_at"],
        }
        for d in rows[: page.limit]
    ]
    return {"items": items, "next_cursor": None}


# --- mutes of notifications -------------------------------------------------------------------


async def mute(
    db: Database, user_id: uuid.UUID, scope: str, target_id: uuid.UUID
) -> dict[str, Any]:
    if scope not in MUTE_SCOPES:
        raise _invalid("scope", "unknown")
    if scope == "post" and await db[POSTS].find_one({"_id": target_id}, {"_id": 1}) is None:
        raise AppError("not_found", 404, "Post not found.")
    if scope == "user" and await db[m.USERS].find_one({"_id": target_id}, {"_id": 1}) is None:
        raise AppError("not_found", 404, "User not found.")
    if scope == "club" and await db[GROUPS].find_one({"_id": target_id}, {"_id": 1}) is None:
        raise AppError("not_found", 404, "Club not found.")
    try:
        await db[MUTES].insert_one(
            {
                "_id": uuid.uuid4(),
                "user_id": user_id,
                "scope": scope,
                "target_id": target_id,
                "created_at": _now(),
            }
        )
    except DuplicateKeyError:
        pass
    return {"scope": scope, "target_id": target_id, "muted": True}


async def unmute(
    db: Database, user_id: uuid.UUID, scope: str, target_id: uuid.UUID
) -> dict[str, Any]:
    await db[MUTES].delete_one({"user_id": user_id, "scope": scope, "target_id": target_id})
    return {"scope": scope, "target_id": target_id, "muted": False}


async def list_mutes(db: Database, user_id: uuid.UUID, page: PageParams) -> dict[str, Any]:
    rows = [
        d
        async for d in db[MUTES].find({"user_id": user_id}).sort("created_at", -1).limit(page.limit)
    ]
    return {
        "items": [
            {"scope": d["scope"], "target_id": d["target_id"], "since": d["created_at"]}
            for d in rows
        ],
        "next_cursor": None,
    }


async def is_muted(
    db: Database,
    user_id: uuid.UUID,
    *,
    actor_id: uuid.UUID | None = None,
    post_id: uuid.UUID | None = None,
    club_id: uuid.UUID | None = None,
) -> bool:
    """True when the person turned notifications off for this post, this user or this club."""
    clauses: list[Document] = []
    if actor_id is not None:
        clauses.append({"scope": "user", "target_id": actor_id})
    if post_id is not None:
        clauses.append({"scope": "post", "target_id": post_id})
    if club_id is not None:
        clauses.append({"scope": "club", "target_id": club_id})
    if not clauses:
        return False
    found = await db[MUTES].find_one({"user_id": user_id, "$or": clauses}, {"_id": 1})
    return found is not None


# --- account deletion -------------------------------------------------------------------------


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[RULE_ACCEPTANCES].delete_one({"_id": user_id})
    await db[BLOCKS].delete_many({"$or": [{"blocker_id": user_id}, {"blocked_id": user_id}]})
    await db[MUTES].delete_many({"user_id": user_id})


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """Rules acceptance, the people the person blocked and what they muted. People who blocked
    the person are not part of the export."""
    acceptance = await db[RULE_ACCEPTANCES].find_one({"_id": user_id})
    blocks = await db[BLOCKS].find({"blocker_id": user_id}).sort("created_at", 1).to_list(None)
    mutes = await db[MUTES].find({"user_id": user_id}).sort("created_at", 1).to_list(None)

    def iso(value: datetime) -> str:
        return str(value.isoformat().replace("+00:00", "Z"))

    return {
        "rules_acceptance": {
            "version": acceptance["version"],
            "age_confirmed": acceptance["age_confirmed"],
            "accepted_at": iso(acceptance["accepted_at"]),
        }
        if acceptance
        else None,
        "blocked_users": [
            {"user_id": str(b["blocked_id"]), "since": iso(b["created_at"])} for b in blocks
        ],
        "muted": [
            {"scope": x["scope"], "target_id": str(x["target_id"]), "since": iso(x["created_at"])}
            for x in mutes
        ],
    }
