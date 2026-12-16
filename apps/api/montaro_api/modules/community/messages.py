"""Community chats: direct chats, chats of friends and club chats (issue #1339).

Who may write: two friends (#1374), two people who follow each other, or who are in the same club (same rule for the
first message and for every later one, so unfollowing ends the writing but not the history). A
chat of friends is made by someone who may write to each person they add. A club chat is open to
the members of the club, whoever they are at that moment.

Blocking is the one of the community (`safety.py`): a blocked pair has no direct chat, the
messages of the other person are never shown, and no notification goes between them. The rules,
the suspension and the rate limits of posts apply (`safety.check_new_message`).

Privacy: a message holds text and at most one attachment (a trail, a plan or a photo of the
author). No position, track or place of the moment is ever stored. A notification never carries
the text of a message. Deleting a message removes it for everybody; deleting an account removes
the messages of the person and their direct chats (`delete_user_data`).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import structlog
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.background import in_background, together
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.community import notifications as community_notifications
from montaro_api.modules.community import safety
from montaro_api.modules.community.friends_schema import FRIENDSHIPS, pair_key
from montaro_api.modules.community.safety_schema import MUTES
from montaro_api.modules.community.messages_schema import (
    CONVERSATIONS,
    MAX_GROUP_MEMBERS,
    MESSAGE_REPORTS,
    MESSAGES,
    READS,
)
from montaro_api.modules.community.messages_schemas import (
    AttachmentIn,
    AttachmentOut,
    ClubOut,
    ConversationCreate,
    ConversationOut,
    ConversationPage,
    LastMessage,
    MessageCreate,
    MessageOut,
    MessagePage,
    ReadOut,
    ReportIn,
    ReportOut,
    ResponseOut,
    UnreadConversation,
    UnreadOut,
)
from montaro_api.modules.community.schema import FOLLOWS
from montaro_api.modules.community.schemas import Author
from montaro_api.modules.groups.schema import GROUP_MEMBERS, GROUPS
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.photos.service import _urls as photo_urls
from montaro_api.modules.plans.schema import PLAN_SHARES, PLANS
from montaro_api.modules.plans.sharing import MAX_SHARES, share_with
from montaro_api.modules.trails.service import display_name as trail_name

log = structlog.get_logger(__name__)

PREVIEW_CHARS = 140


def _ms(value: datetime) -> datetime:
    return value.replace(microsecond=value.microsecond // 1000 * 1000)


def _millis(value: datetime) -> int:
    return round(value.timestamp() * 1000)


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


def _not_found(what: str = "Conversation") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _not_allowed() -> AppError:
    return AppError(
        "message_not_allowed", 403,
        "Only people who follow each other or share a club can write to each other.",
    )  # fmt: skip


# --- who may write ----------------------------------------------------------------------------


async def _active_user(db: Database, user_id: uuid.UUID) -> Document | None:
    return await db[m.USERS].find_one({"_id": user_id, "deleted_at": None}, {"_id": 1})


async def _club_ids_of(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(await db[GROUP_MEMBERS].distinct("group_id", {"user_id": user_id}))


async def may_message(db: Database, a: uuid.UUID, b: uuid.UUID) -> bool:
    """Not blocked, and the two are friends (#1374), follow each other or are in the same club."""
    if a == b:
        return False
    blocked, writable = await together(safety.is_blocked_between(db, a, b), _writable(db, a, [b]))
    return not blocked and b in writable


async def _writable(
    db: Database, user_id: uuid.UUID, others: list[uuid.UUID]
) -> set[uuid.UUID]:
    """Those of `others` the person may write to, leaving blocks aside (the caller checks them).
    The number of queries does not grow with the number of people."""
    if not others:
        return set()
    following, followers, befriended, clubs = await together(
        db[FOLLOWS].distinct(
            "followee_id", {"follower_id": user_id, "followee_id": {"$in": others}}
        ),
        db[FOLLOWS].distinct(
            "follower_id", {"followee_id": user_id, "follower_id": {"$in": others}}
        ),
        db[FRIENDSHIPS].distinct(
            "user_ids",
            {"pair_key": {"$in": [pair_key(user_id, i) for i in others]}, "status": "accepted"},
        ),
        _club_ids_of(db, user_id),
    )
    allowed = (set(following) & set(followers)) | (set(befriended) & set(others))
    left = [i for i in others if i not in allowed]
    if left and clubs:
        allowed.update(
            await db[GROUP_MEMBERS].distinct(
                "user_id", {"user_id": {"$in": left}, "group_id": {"$in": clubs}}
            )
        )
    return allowed - {user_id}


async def _participants(db: Database, conv: Document) -> list[uuid.UUID]:
    if conv["kind"] == "club":
        return list(await db[GROUP_MEMBERS].distinct("user_id", {"group_id": conv["club_id"]}))
    return list(conv["member_ids"])


async def _is_participant(db: Database, conv: Document, user_id: uuid.UUID) -> bool:
    if conv["kind"] == "club":
        found = await db[GROUP_MEMBERS].find_one(
            {"group_id": conv["club_id"], "user_id": user_id}, {"_id": 1}
        )
        return found is not None
    return user_id in conv["member_ids"]


async def _conversation(db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID) -> Document:
    """404 also when the person is not in the conversation, or it is a direct chat with somebody
    blocked in either direction."""
    conv = await db[CONVERSATIONS].find_one({"_id": conversation_id})
    if conv is None or not await _is_participant(db, conv, user_id):
        raise _not_found()
    if conv["kind"] == "direct":
        other = _other(conv, user_id)
        if other is not None and await safety.is_blocked_between(db, user_id, other):
            raise _not_found()
    return conv


def _other(conv: Document, user_id: uuid.UUID) -> uuid.UUID | None:
    others = [i for i in conv["member_ids"] if i != user_id]
    return others[0] if others else None


async def _ensure_may_write(db: Database, conv: Document, user_id: uuid.UUID) -> None:
    if conv["kind"] != "direct":
        return
    other = _other(conv, user_id)
    if other is None or not await may_message(db, user_id, other):
        raise _not_allowed()


# --- creating conversations -------------------------------------------------------------------


def _direct_key(a: uuid.UUID, b: uuid.UUID) -> str:
    return ":".join(sorted((str(a), str(b))))


async def _new_conversation(db: Database, doc: Document) -> Document:
    stamp = _ms(m.now())
    full: Document = {
        "_id": uuid.uuid4(),
        "last_message_at": stamp,
        "created_at": stamp,
        "has_messages": False,
        **doc,
    }
    await db[CONVERSATIONS].insert_one(full)
    return full


async def create_conversation(
    db: Database, user_id: uuid.UUID, body: ConversationCreate
) -> ConversationOut:
    await safety.require_may_post(db, user_id)
    if body.kind == "direct":
        conv = await _create_direct(db, user_id, body)
    elif body.kind == "group":
        conv = await _create_group(db, user_id, body)
    else:
        conv = await _create_club(db, user_id, body)
    return (await _outs(db, user_id, [conv]))[0]


async def _create_direct(db: Database, user_id: uuid.UUID, body: ConversationCreate) -> Document:
    other = body.user_id
    if other is None or other == user_id:
        raise _invalid("user_id", "invalid")
    key = _direct_key(user_id, other)
    active, allowed, existing = await together(
        _active_user(db, other),
        may_message(db, user_id, other),
        db[CONVERSATIONS].find_one({"direct_key": key}),
    )
    if active is None:
        raise _not_found("User")
    if not allowed:
        raise _not_allowed()
    if existing is not None:
        return existing
    try:
        return await _new_conversation(
            db,
            {"kind": "direct", "member_ids": [user_id, other], "direct_key": key,
             "title": None, "created_by": user_id},
        )  # fmt: skip
    except DuplicateKeyError:
        found = await db[CONVERSATIONS].find_one({"direct_key": key})
        if found is None:  # pragma: no cover - the unique key says it exists
            raise
        return found


async def _create_group(db: Database, user_id: uuid.UUID, body: ConversationCreate) -> Document:
    others = list(dict.fromkeys(i for i in body.member_ids if i != user_id))
    if not others:
        raise _invalid("member_ids", "required")
    if len(others) + 1 > MAX_GROUP_MEMBERS:
        raise _invalid("member_ids", "too_many")
    active, writable, blocked = await together(
        db[m.USERS].distinct("_id", {"_id": {"$in": others}, "deleted_at": None}),
        _writable(db, user_id, others),
        safety.blocked_between(db, user_id),
    )
    for other in others:
        if other not in active:
            raise _not_found("User")
        if other in blocked or other not in writable:
            raise AppError(
                "message_not_allowed", 403,
                "Only people who follow each other or share a club can be added.",
                {"user_id": str(other)},
            )  # fmt: skip
    return await _new_conversation(
        db,
        {"kind": "group", "member_ids": [user_id, *others], "title": body.title,
         "created_by": user_id},
    )  # fmt: skip


async def _create_club(db: Database, user_id: uuid.UUID, body: ConversationCreate) -> Document:
    club_id = body.club_id
    if club_id is None:
        raise _invalid("club_id", "required")
    club = await db[GROUPS].find_one({"_id": club_id}, {"name": 1})
    member = await db[GROUP_MEMBERS].find_one({"group_id": club_id, "user_id": user_id}, {"_id": 1})
    if club is None or member is None:
        raise _not_found("Club")
    existing = await db[CONVERSATIONS].find_one({"club_id": club_id})
    if existing is not None:
        return existing
    try:
        return await _new_conversation(
            db, {"kind": "club", "club_id": club_id, "title": None, "created_by": user_id}
        )
    except DuplicateKeyError:
        found = await db[CONVERSATIONS].find_one({"club_id": club_id})
        if found is None:  # pragma: no cover
            raise
        return found


async def leave_conversation(db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID) -> None:
    """Leaving a chat of friends. A direct chat or a club chat cannot be left (the club chat
    follows the membership of the club; mute the club to stop its notifications)."""
    conv = await _conversation(db, user_id, conversation_id)
    if conv["kind"] != "group":
        raise AppError("not_supported", 422, "Only a chat of friends can be left.")
    remaining = [i for i in conv["member_ids"] if i != user_id]
    if len(remaining) < 2:
        await _drop_conversation(db, conversation_id)
        return
    await db[CONVERSATIONS].update_one({"_id": conversation_id}, {"$set": {"member_ids": remaining}})
    await db[READS].delete_one({"conversation_id": conversation_id, "user_id": user_id})
    await db[MESSAGES].update_many(
        {"conversation_id": conversation_id, "responses.user_id": user_id},
        {"$pull": {"responses": {"user_id": user_id}}},
    )


async def _drop_conversation(db: Database, conversation_id: uuid.UUID) -> None:
    await db[MESSAGES].delete_many({"conversation_id": conversation_id})
    await db[READS].delete_many({"conversation_id": conversation_id})
    await db[CONVERSATIONS].delete_one({"_id": conversation_id})


# --- reading conversations --------------------------------------------------------------------


async def _authors(db: Database, ids: set[uuid.UUID]) -> dict[uuid.UUID, Author]:
    users = db[m.USERS].find({"_id": {"$in": list(ids)}}, {"display_name": 1, "avatar": 1})
    return {
        u["_id"]: Author(id=u["_id"], display_name=u["display_name"], avatar=u.get("avatar"))
        async for u in users
    }


def _author(authors: dict[uuid.UUID, Author], user_id: uuid.UUID) -> Author:
    return authors.get(user_id) or Author(id=user_id, display_name="")


async def _last_messages(
    db: Database, ids: list[uuid.UUID], blocked: list[uuid.UUID]
) -> dict[uuid.UUID, Document]:
    """The newest message of each conversation, without those of blocked people."""
    cursor = await db[CONVERSATIONS].aggregate(
        [
            {"$match": {"_id": {"$in": ids}}},
            {
                "$lookup": {
                    "from": MESSAGES,
                    "localField": "_id",
                    "foreignField": "conversation_id",
                    "pipeline": [
                        {"$match": {"author_id": {"$nin": blocked}}},
                        {"$sort": {"created_at": -1, "_id": -1}},
                        {"$limit": 1},
                    ],
                    "as": "last",
                }
            },
            {"$project": {"last": 1}},
        ]
    )
    return {r["_id"]: r["last"][0] for r in await cursor.to_list(None) if r["last"]}


async def _club_sizes(db: Database, club_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not club_ids:
        return {}
    cursor = await db[GROUP_MEMBERS].aggregate(
        [
            {"$match": {"group_id": {"$in": club_ids}}},
            {"$group": {"_id": "$group_id", "count": {"$sum": 1}}},
        ]
    )
    return {r["_id"]: r["count"] for r in await cursor.to_list(None)}


async def _outs(
    db: Database,
    user_id: uuid.UUID,
    convs: list[Document],
    blocked: list[uuid.UUID] | None = None,
) -> list[ConversationOut]:
    if not convs:
        return []
    if blocked is None:
        blocked = await safety.blocked_between(db, user_id)
    ids = [c["_id"] for c in convs]
    club_ids = [c["club_id"] for c in convs if c["kind"] == "club"]
    people: set[uuid.UUID] = set()
    direct: set[uuid.UUID] = set()
    for conv in convs:
        if conv["kind"] != "club":
            people.update(i for i in conv["member_ids"] if i != user_id)
        if conv["kind"] == "direct":
            direct.update(i for i in conv["member_ids"] if i != user_id and i not in blocked)
    lasts, read_rows, club_rows, sizes, authors, writable = await together(
        _last_messages(db, ids, blocked),
        db[READS].find({"user_id": user_id, "conversation_id": {"$in": ids}}).to_list(None),
        db[GROUPS].find({"_id": {"$in": club_ids}}, {"name": 1}).to_list(None),
        _club_sizes(db, club_ids),
        _authors(db, people),
        _writable(db, user_id, list(direct)),
    )
    reads = {r["conversation_id"]: r["read_at"] for r in read_rows}
    clubs = {g["_id"]: g["name"] for g in club_rows}
    out: list[ConversationOut] = []
    for conv in convs:
        last = lasts.get(conv["_id"])
        read_at = reads.get(conv["_id"])
        unread = (
            last is not None
            and last["author_id"] != user_id
            and (read_at is None or read_at < last["created_at"])
        )
        if conv["kind"] == "club":
            members: list[Author] = []
            count = sizes.get(conv["club_id"], 0)
            club = ClubOut(id=conv["club_id"], name=clubs.get(conv["club_id"], ""))
            can_write = True
        else:
            others = [i for i in conv["member_ids"] if i != user_id and i not in blocked]
            members = [_author(authors, i) for i in others]
            count = len(conv["member_ids"])
            club = None
            can_write = (
                others[0] in writable
                if conv["kind"] == "direct" and others
                else conv["kind"] == "group"
            )
        out.append(
            ConversationOut(
                id=conv["_id"],
                kind=conv["kind"],
                title=conv.get("title"),
                club=club,
                members=members,
                member_count=count,
                last_message=LastMessage(
                    author_id=last["author_id"],
                    text=last["text"][:PREVIEW_CHARS],
                    has_attachment=last.get("attachment") is not None,
                    created_at=last["created_at"],
                )
                if last
                else None,
                unread=unread,
                can_write=can_write,
                created_at=conv["created_at"],
                last_message_at=conv["last_message_at"],
            )
        )
    return out


def _my_conversations_query(user_id: uuid.UUID, club_ids: list[uuid.UUID], blocked: list[uuid.UUID]) -> Document:
    return {
        "$and": [
            {"$or": [{"member_ids": user_id}, {"club_id": {"$in": club_ids}}]},
            # A chat somebody opened for you shows up when the first message is written.
            {"$or": [{"created_by": user_id}, {"has_messages": True}]},
            {"$nor": [{"kind": "direct", "member_ids": {"$in": blocked}}]},
        ]
    }


async def my_conversation_ids(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    clubs = await _club_ids_of(db, user_id)
    return list(
        await db[CONVERSATIONS].distinct(
            "_id", {"$or": [{"member_ids": user_id}, {"club_id": {"$in": clubs}}]}
        )
    )


async def list_conversations(
    db: Database, user_id: uuid.UUID, page: PageParams
) -> ConversationPage:
    clubs, blocked = await together(
        _club_ids_of(db, user_id), safety.blocked_between(db, user_id)
    )
    query = _my_conversations_query(user_id, clubs, blocked)
    if page.cursor is not None:
        when, last_id = _cursor_point(page.cursor.k, page.cursor.id)
        query["$and"].append(
            {"$or": [{"last_message_at": {"$lt": when}},
                     {"last_message_at": when, "_id": {"$lt": last_id}}]}
        )  # fmt: skip
    rows = (
        await db[CONVERSATIONS]
        .find(query)
        .sort([("last_message_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    more = len(rows) > page.limit
    rows = rows[: page.limit]
    items = await _outs(db, user_id, rows, blocked)
    cursor = encode_cursor(_millis(rows[-1]["last_message_at"]), rows[-1]["_id"]) if more else None
    return ConversationPage(items=items, next_cursor=cursor)


async def get_conversation(
    db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID
) -> ConversationOut:
    conv = await _conversation(db, user_id, conversation_id)
    return (await _outs(db, user_id, [conv]))[0]


def _cursor_point(k: Any, raw_id: str) -> tuple[datetime, uuid.UUID]:
    try:
        return (
            datetime.fromtimestamp(int(k) / 1000, tz=m.now().tzinfo),
            uuid.UUID(raw_id),
        )
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise _invalid("cursor", "invalid") from exc


async def mark_read(db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID) -> ReadOut:
    await _conversation(db, user_id, conversation_id)
    stamp = _ms(m.now())
    await db[READS].update_one(
        {"conversation_id": conversation_id, "user_id": user_id},
        {"$set": {"read_at": stamp}, "$setOnInsert": {"_id": uuid.uuid4()}},
        upsert=True,
    )
    return ReadOut(conversation_id=conversation_id, read_at=stamp)


# --- unread counter ---------------------------------------------------------------------------

# A conversation counts at most this many unread messages, and at most this many conversations
# are looked at (the most recent ones): the counter of the top bar needs no exact big numbers.
UNREAD_CAP = 99
UNREAD_CONVERSATIONS_SCANNED = 200
_LONG_AGO = datetime(1970, 1, 1, tzinfo=UTC)


async def unread_counts(db: Database, user_id: uuid.UUID) -> UnreadOut:
    """Unread messages of the person: the total and the count of each conversation with some.

    A message is unread when somebody else wrote it after the last read of the conversation (a
    conversation never read counts all its messages). Messages of people blocked in either
    direction are not counted, and neither are those of people the person muted, nor the whole
    chat of a muted club. The read marks are the ones of `mark_read` (#1339)."""
    clubs, blocked, mutes = await together(
        _club_ids_of(db, user_id),
        safety.blocked_between(db, user_id),
        db[MUTES]
        .find({"user_id": user_id, "scope": {"$in": ["user", "club"]}}, {"scope": 1, "target_id": 1})
        .to_list(None),
    )
    muted_clubs = [r["target_id"] for r in mutes if r["scope"] == "club"]
    skipped = list({*blocked, *(r["target_id"] for r in mutes if r["scope"] == "user"), user_id})
    cursor = await db[CONVERSATIONS].aggregate(
        [
            {"$match": _my_conversations_query(user_id, clubs, blocked)},
            {"$match": {"club_id": {"$nin": muted_clubs}}},
            {"$sort": {"last_message_at": -1, "_id": -1}},
            {"$limit": UNREAD_CONVERSATIONS_SCANNED},
            {"$project": {"last_message_at": 1}},
            {
                "$lookup": {
                    "from": READS,
                    "localField": "_id",
                    "foreignField": "conversation_id",
                    "pipeline": [{"$match": {"user_id": user_id}}, {"$project": {"read_at": 1}}],
                    "as": "read",
                }
            },
            {"$set": {"read_at": {"$ifNull": [{"$first": "$read.read_at"}, _LONG_AGO]}}},
            # Nothing was written after the last read: most chats end here.
            {"$match": {"$expr": {"$gt": ["$last_message_at", "$read_at"]}}},
            {
                "$lookup": {
                    "from": MESSAGES,
                    "localField": "_id",
                    "foreignField": "conversation_id",
                    "let": {"read_at": "$read_at"},
                    "pipeline": [
                        {
                            "$match": {
                                "author_id": {"$nin": skipped},
                                "$expr": {"$gt": ["$created_at", "$$read_at"]},
                            }
                        },
                        {"$limit": UNREAD_CAP},
                        {"$project": {"_id": 1}},
                    ],
                    "as": "unread",
                }
            },
            {"$project": {"count": {"$size": "$unread"}}},
        ]
    )
    items = [
        UnreadConversation(conversation_id=r["_id"], count=r["count"])
        for r in await cursor.to_list(None)
        if r["count"]
    ]
    return UnreadOut(total=sum(i.count for i in items), conversations=items)


# --- messages ---------------------------------------------------------------------------------


async def _attachments(
    db: Database, items: list[Document], locale: str
) -> dict[tuple[str, uuid.UUID], AttachmentOut]:
    """The name or picture of what the messages point to. Gone or hidden: `available: false`."""
    wanted: dict[str, set[uuid.UUID]] = {"trail": set(), "plan": set(), "photo": set()}
    for item in items:
        if item.get("attachment"):
            wanted[item["attachment"]["kind"]].add(item["attachment"]["id"])
    out: dict[tuple[str, uuid.UUID], AttachmentOut] = {}
    if not any(wanted.values()):
        return out
    trail_docs, plan_docs, photo_ids = await together(
        db[m.TRAILS]
        .find(
            {"_id": {"$in": list(wanted["trail"])}, "status": "active"},
            {"name": 1, "from_name": 1, "to_name": 1, "slug": 1},
        )
        .to_list(None),
        db[PLANS].find({"_id": {"$in": list(wanted["plan"])}}, {"name": 1}).to_list(None),
        db[PHOTOS].distinct("_id", {"_id": {"$in": list(wanted["photo"])}, "status": "visible"}),
    )
    trails = {t["_id"]: t for t in trail_docs}
    plans = {p["_id"]: p for p in plan_docs}
    for trail_id in wanted["trail"]:
        trail = trails.get(trail_id)
        out[("trail", trail_id)] = AttachmentOut(
            kind="trail", id=trail_id, available=trail is not None,
            name=trail_name(trail, locale) if trail else None,
            slug=trail.get("slug") if trail else None,
        )  # fmt: skip
    for plan_id in wanted["plan"]:
        plan = plans.get(plan_id)
        out[("plan", plan_id)] = AttachmentOut(
            kind="plan", id=plan_id, available=plan is not None,
            name=plan["name"] if plan else None,
        )  # fmt: skip
    for photo_id in wanted["photo"]:
        shown = photo_id in photo_ids
        out[("photo", photo_id)] = AttachmentOut(
            kind="photo", id=photo_id, available=shown,
            thumb_url=photo_urls(photo_id).thumb_400 if shown else None,
        )  # fmt: skip
    return out


async def _message_outs(
    db: Database, user_id: uuid.UUID, rows: list[Document], locale: str, blocked: list[uuid.UUID]
) -> list[MessageOut]:
    people = {r["author_id"] for r in rows}
    for r in rows:
        people.update(x["user_id"] for x in r.get("responses", []))
    authors, attachments = await together(
        _authors(db, people), _attachments(db, rows, locale)
    )
    out: list[MessageOut] = []
    for r in rows:
        responses = [
            ResponseOut(user=_author(authors, x["user_id"]), answer=x["answer"], at=x["at"])
            for x in r.get("responses", [])
            if x["user_id"] not in blocked
        ]
        attachment = r.get("attachment")
        out.append(
            MessageOut(
                id=r["_id"],
                conversation_id=r["conversation_id"],
                author=_author(authors, r["author_id"]),
                kind=r["kind"],
                text=r["text"],
                attachment=attachments.get((attachment["kind"], attachment["id"]))
                if attachment
                else None,
                responses=responses,
                my_answer=next(
                    (x["answer"] for x in r.get("responses", []) if x["user_id"] == user_id), None
                ),
                mine=r["author_id"] == user_id,
                created_at=r["created_at"],
            )
        )
    return out


async def list_messages(
    db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID, page: PageParams, locale: str
) -> MessagePage:
    """Newest first. The messages of people blocked in either direction are left out."""
    _, blocked = await together(
        _conversation(db, user_id, conversation_id), safety.blocked_between(db, user_id)
    )
    query: Document = {"conversation_id": conversation_id, "author_id": {"$nin": blocked}}
    if page.cursor is not None:
        when, last_id = _cursor_point(page.cursor.k, page.cursor.id)
        query["$or"] = [
            {"created_at": {"$lt": when}},
            {"created_at": when, "_id": {"$lt": last_id}},
        ]
    rows = (
        await db[MESSAGES]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    more = len(rows) > page.limit
    rows = rows[: page.limit]
    items = await _message_outs(db, user_id, rows, locale, blocked)
    cursor = encode_cursor(_millis(rows[-1]["created_at"]), rows[-1]["_id"]) if more else None
    return MessagePage(items=items, next_cursor=cursor)


async def _check_attachment(
    db: Database, user_id: uuid.UUID, attachment: AttachmentIn, recipients: list[uuid.UUID]
) -> None:
    """The author may attach an active trail, their own plan or one of their own visible photos.
    A plan is shared with the other people of the chat (the same sharing as the plan page, so
    they can open it); nothing is shared before every check passed."""
    if attachment.kind == "trail":
        found = await db[m.TRAILS].find_one({"_id": attachment.id, "status": "active"}, {"_id": 1})
    elif attachment.kind == "photo":
        found = await db[PHOTOS].find_one(
            {"_id": attachment.id, "author_id": user_id, "status": "visible"}, {"_id": 1}
        )
    else:
        found = await db[PLANS].find_one({"_id": attachment.id, "user_id": user_id}, {"_id": 1})
    if found is None:
        raise _invalid("attachment.id", "not_found")
    if attachment.kind == "plan":
        existing = set(await db[PLAN_SHARES].distinct("recipient_id", {"plan_id": attachment.id}))
        if len(existing | set(recipients)) > MAX_SHARES:
            raise AppError(
                "share_limit_reached", 422,
                f"A plan can be shared with at most {MAX_SHARES} accounts.", {"limit": MAX_SHARES},
            )  # fmt: skip


async def _visible_recipients(
    db: Database, conv: Document, user_id: uuid.UUID
) -> tuple[list[uuid.UUID], list[uuid.UUID]]:
    """The other people of the chat who are not blocked in either direction and still exist, and
    the people blocked in either direction."""
    blocked, members = await together(
        safety.blocked_between(db, user_id), _participants(db, conv)
    )
    others = [i for i in members if i != user_id and i not in blocked]
    active = await db[m.USERS].distinct("_id", {"_id": {"$in": others}, "deleted_at": None})
    return list(active), blocked


async def send_message(
    db: Database,
    user_id: uuid.UUID,
    conversation_id: uuid.UUID,
    body: MessageCreate,
    locale: str,
) -> MessageOut:
    conv = await _conversation(db, user_id, conversation_id)
    _, _, (recipients, blocked) = await together(
        safety.check_new_message(db, user_id, body.text),
        _ensure_may_write(db, conv, user_id),
        _visible_recipients(db, conv, user_id),
    )
    if body.attachment is not None:
        await _check_attachment(db, user_id, body.attachment, recipients)
        if body.attachment.kind == "plan":
            for recipient in recipients:
                await share_with(db, user_id, body.attachment.id, recipient)

    stamp = _ms(m.now())
    previous = conv["last_message_at"] if conv.get("has_messages") else None
    message: Document = {
        "_id": uuid.uuid4(),
        "conversation_id": conversation_id,
        "author_id": user_id,
        "kind": "join" if body.join else "text",
        "text": body.text,
        "attachment": {"kind": body.attachment.kind, "id": body.attachment.id}
        if body.attachment
        else None,
        "responses": [],
        "created_at": stamp,
    }
    await db[MESSAGES].insert_one(message)
    _, _, outs = await together(
        # `$max`: of two messages sent at once, the newer one gives the time of the chat.
        db[CONVERSATIONS].update_one(
            {"_id": conversation_id},
            {"$max": {"last_message_at": stamp}, "$set": {"has_messages": True}},
        ),
        db[READS].update_one(
            {"conversation_id": conversation_id, "user_id": user_id},
            {"$set": {"read_at": stamp}, "$setOnInsert": {"_id": uuid.uuid4()}},
            upsert=True,
        ),
        _message_outs(db, user_id, [message], locale, blocked),
    )
    await _notify_recipients(db, conv, user_id, recipients, previous, message["kind"])
    return outs[0]  # type: ignore[no-any-return]


@in_background
async def _notify_recipients(
    db: Database,
    conv: Document,
    actor_id: uuid.UUID,
    recipients: list[uuid.UUID],
    previous: datetime | None,
    kind: str,
) -> None:
    """Only the people who had read everything are told: a long exchange is one notification,
    not one per message."""
    reads = {
        r["user_id"]: r["read_at"]
        async for r in db[READS].find(
            {"conversation_id": conv["_id"], "user_id": {"$in": recipients}}
        )
    }
    for recipient in recipients:
        read_at = reads.get(recipient)
        caught_up = previous is None or (read_at is not None and read_at >= previous)
        if caught_up or kind == "join":
            await community_notifications.notify_message(db, actor_id, recipient, conv, kind)


async def delete_message(
    db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID, message_id: uuid.UUID
) -> None:
    """Only the author deletes a message, and it disappears for everybody."""
    await _conversation(db, user_id, conversation_id)
    removed = await db[MESSAGES].delete_one(
        {"_id": message_id, "conversation_id": conversation_id, "author_id": user_id}
    )
    if removed.deleted_count == 0:
        raise _not_found("Message")


async def _visible_message(
    db: Database, user_id: uuid.UUID, conversation_id: uuid.UUID, message_id: uuid.UUID
) -> tuple[Document, Document]:
    conv = await _conversation(db, user_id, conversation_id)
    message = await db[MESSAGES].find_one({"_id": message_id, "conversation_id": conversation_id})
    if message is None or await safety.is_blocked_between(db, user_id, message["author_id"]):
        raise _not_found("Message")
    return conv, message


async def respond(
    db: Database,
    user_id: uuid.UUID,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    answer: str,
    locale: str,
) -> MessageOut:
    """The answer to "vin cu mine?". One answer per person, changed by sending another."""
    conv, message = await _visible_message(db, user_id, conversation_id, message_id)
    if message["kind"] != "join":
        raise AppError("not_supported", 422, "This message does not ask for an answer.")
    if message["author_id"] == user_id:
        raise AppError("not_supported", 422, "You cannot answer your own question.")
    await _ensure_may_write(db, conv, user_id)
    await db[MESSAGES].update_one(
        {"_id": message_id}, {"$pull": {"responses": {"user_id": user_id}}}
    )
    await db[MESSAGES].update_one(
        {"_id": message_id},
        {"$push": {"responses": {"user_id": user_id, "answer": answer, "at": _ms(m.now())}}},
    )
    await community_notifications.notify_join_answer(
        db, user_id, message["author_id"], conv, answer
    )
    fresh, blocked = await together(
        db[MESSAGES].find_one({"_id": message_id}), safety.blocked_between(db, user_id)
    )
    return (await _message_outs(db, user_id, [fresh or message], locale, blocked))[0]


async def report_message(
    db: Database,
    user_id: uuid.UUID,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    body: ReportIn,
) -> ReportOut:
    """Reporting a message. It keeps a copy of the text, for the moderators only; the author is
    not told. A message of somebody blocked is not visible, so it cannot be reported here."""
    _, message = await _visible_message(db, user_id, conversation_id, message_id)
    if message["author_id"] == user_id:
        raise AppError("not_supported", 422, "You cannot report your own message.")
    try:
        await db[MESSAGE_REPORTS].insert_one(
            {
                "_id": uuid.uuid4(),
                "message_id": message_id,
                "conversation_id": conversation_id,
                "reporter_id": user_id,
                "author_id": message["author_id"],
                "reason": body.reason,
                "text": body.text,
                "text_copy": message["text"],
                "attachment": message.get("attachment"),
                "created_at": _ms(m.now()),
            }
        )
    except DuplicateKeyError:
        pass  # the same report twice
    return ReportOut(message_id=message_id)


# --- real time --------------------------------------------------------------------------------


def parse_event_id(raw: str | None) -> tuple[datetime, uuid.UUID] | None:
    """`<milliseconds>:<message id>`, the `id` of an event and the `Last-Event-ID` of a
    reconnecting client."""
    if not raw:
        return None
    try:
        millis, _, message_id = raw.partition(":")
        return datetime.fromtimestamp(int(millis) / 1000, tz=m.now().tzinfo), uuid.UUID(message_id)
    except (ValueError, OverflowError, OSError) as exc:
        raise _invalid("after", "invalid") from exc


def event_id(message: Document) -> str:
    return f"{_millis(message['created_at'])}:{message['_id']}"


async def new_messages_since(
    db: Database, user_id: uuid.UUID, since: tuple[datetime, uuid.UUID], limit: int = 50
) -> list[Document]:
    """Messages after a point (a time and an id), in the conversations of the person, from people
    not blocked in either direction. The stream sends only ids; the client reads the content
    through the normal endpoints, which check access again."""
    when, last_id = since
    conversations, blocked = await together(
        my_conversation_ids(db, user_id), safety.blocked_between(db, user_id)
    )
    if not conversations:
        return []
    return (
        await db[MESSAGES]
        .find(
            {
                "conversation_id": {"$in": conversations},
                "author_id": {"$nin": blocked},
                "$or": [
                    {"created_at": {"$gt": when}},
                    {"created_at": when, "_id": {"$gt": last_id}},
                ],
            },
            {"conversation_id": 1, "created_at": 1},
        )
        .sort([("created_at", 1), ("_id", 1)])
        .limit(limit)
        .to_list(None)
    )


# --- account deletion and export --------------------------------------------------------------


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    """Direct chats of the person go whole (their messages and the other person's, which cannot
    stay without them); in a chat of friends the person leaves and their messages go; in a club
    chat only their messages go. Their answers, reads and reports go too."""
    for conversation_id in await db[CONVERSATIONS].distinct(
        "_id", {"kind": "direct", "member_ids": user_id}
    ):
        await _drop_conversation(db, conversation_id)
    async for conv in db[CONVERSATIONS].find({"kind": "group", "member_ids": user_id}):
        remaining = [i for i in conv["member_ids"] if i != user_id]
        if len(remaining) < 2:
            await _drop_conversation(db, conv["_id"])
        else:
            await db[CONVERSATIONS].update_one(
                {"_id": conv["_id"]}, {"$set": {"member_ids": remaining}}
            )
    await db[MESSAGES].delete_many({"author_id": user_id})
    await db[MESSAGES].update_many(
        {"responses.user_id": user_id}, {"$pull": {"responses": {"user_id": user_id}}}
    )
    await db[READS].delete_many({"user_id": user_id})
    await db[MESSAGE_REPORTS].delete_many(
        {"$or": [{"reporter_id": user_id}, {"author_id": user_id}]}
    )


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The messages the person wrote, with the chat they belong to, and their reports. The
    other people's messages are not part of the export."""

    def iso(value: datetime) -> str:
        return str(value.isoformat().replace("+00:00", "Z"))

    messages = await db[MESSAGES].find({"author_id": user_id}).sort("created_at", 1).to_list(None)
    reports = (
        await db[MESSAGE_REPORTS].find({"reporter_id": user_id}).sort("created_at", 1).to_list(None)
    )
    return {
        "messages": [
            {
                "id": str(x["_id"]),
                "conversation_id": str(x["conversation_id"]),
                "kind": x["kind"],
                "text": x["text"],
                "attachment": {"kind": x["attachment"]["kind"], "id": str(x["attachment"]["id"])}
                if x.get("attachment")
                else None,
                "created_at": iso(x["created_at"]),
            }
            for x in messages
        ],
        "message_reports": [
            {
                "message_id": str(r["message_id"]),
                "reason": r["reason"],
                "text": r.get("text"),
                "created_at": iso(r["created_at"]),
            }
            for r in reports
        ],
    }
