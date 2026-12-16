"""Clubs and their forum (issue #1338), on top of the `groups` module.

A club is a `groups` document with `kind: "club"`; its members are `group_members` (so the posts
with the `group` visibility, the club chat and the club mute keep working). Roles are stored as
`organizer`/`guide`/`member` and shown as `admin`/`moderator`/`member`.

SQL -> MongoDB: the issues that mention clubs describe no SQL; the forum, the events and the
answers are four new collections (`clubs_schema.py`) and `ON DELETE CASCADE` is
`groups.service.delete_group`.

Safety (#1341) is reused: the community rules must be accepted, a suspended person cannot write,
topics and comments have rate limits and the spam checks, and a person never sees the topics or
comments of someone they blocked or who blocked them. Nothing here shows a position, ranks
people or counts anything but members, comments and answers.
"""

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.core.text import normalize
from montaro_api.modules.community import safety
from montaro_api.modules.community import service as posts_service
from montaro_api.modules.community.clubs_schema import (
    API_ROLE,
    CLUB_EVENT_RSVPS,
    CLUB_EVENTS,
    MAX_CLUB_MEMBERS,
    MAX_PINNED,
    STORED_ROLE,
    TOPIC_COMMENTS,
    TOPICS,
)
from montaro_api.modules.community.clubs_schemas import (
    Club,
    ClubCreate,
    ClubEvent,
    ClubEventPage,
    ClubPage,
    ClubPatch,
    CommentIn,
    CountyRef,
    EventCreate,
    InviteOut,
    JoinIn,
    LinkRef,
    Member,
    MemberPage,
    Topic,
    TopicComment,
    TopicCommentPage,
    TopicCreate,
    TopicPage,
    TopicPatch,
)
from montaro_api.modules.community.schemas import Author, PostPage
from montaro_api.modules.groups.schema import GROUP_INVITES, GROUP_MEMBERS, GROUPS, INVITE_TTL
from montaro_api.modules.groups.service import new_token, token_hash
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.trails.service import display_name as trail_name

STAFF = ("organizer", "guide")


def _now() -> datetime:
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found(what: str = "Club") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _forbidden() -> AppError:
    return AppError("forbidden", 403, "You may not do this in this club.")


def _not_a_member() -> AppError:
    return AppError("not_a_member", 403, "You are not a member of this club.")


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


def invite_url(token: str) -> str:
    return f"{get_settings().web_url.rstrip('/')}/community/clubs/join?token={token}"


# --- access -------------------------------------------------------------------------------------


async def _club(db: Database, club_id: uuid.UUID) -> Document:
    club = await db[GROUPS].find_one({"_id": club_id, "kind": "club"})
    if club is None:
        raise _not_found()
    return club


async def _membership(db: Database, club_id: uuid.UUID, user_id: uuid.UUID) -> Document | None:
    return await db[GROUP_MEMBERS].find_one({"group_id": club_id, "user_id": user_id})


async def _visible(
    db: Database, club_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Document, Document | None]:
    """The club and the caller's membership. A private club is `404` for people who are not in
    it, with no hint that it exists."""
    club = await _club(db, club_id)
    membership = await _membership(db, club_id, user_id)
    if membership is None and club["club_type"] == "private":
        raise _not_found()
    return club, membership


async def _member(db: Database, club_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Document, Document]:
    club = await _club(db, club_id)
    membership = await _membership(db, club_id, user_id)
    if membership is None:
        if club["club_type"] == "private":
            raise _not_found()
        raise _not_a_member()
    return club, membership


async def _staff(db: Database, club_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Document, Document]:
    club, membership = await _member(db, club_id, user_id)
    if membership["role"] not in STAFF:
        raise _forbidden()
    return club, membership


async def _admin(db: Database, club_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Document, Document]:
    club, membership = await _member(db, club_id, user_id)
    if membership["role"] != "organizer":
        raise _forbidden()
    return club, membership


# --- reading ------------------------------------------------------------------------------------


async def _counties(db: Database, ids: set[uuid.UUID]) -> dict[uuid.UUID, CountyRef]:
    if not ids:
        return {}
    return {
        a["_id"]: CountyRef(id=a["_id"], name=a.get("name"))
        async for a in db[m.AREAS].find({"_id": {"$in": list(ids)}}, {"name": 1})
    }


async def _to_clubs(db: Database, clubs: list[Document], user_id: uuid.UUID) -> list[Club]:
    counties = await _counties(db, {c["county_id"] for c in clubs if c.get("county_id")})
    mine = {
        r["group_id"]: r["role"]
        async for r in db[GROUP_MEMBERS].find(
            {"user_id": user_id, "group_id": {"$in": [c["_id"] for c in clubs]}}
        )
    }
    return [
        Club(
            id=c["_id"],
            name=c["name"],
            description=c.get("description", ""),
            club_type=c["club_type"],
            interest=c.get("interest"),
            county=counties.get(c["county_id"]) if c.get("county_id") else None,
            rules=c.get("rules", ""),
            member_count=c["member_count"],
            my_role=API_ROLE[mine[c["_id"]]] if c["_id"] in mine else None,
            created_at=c["created_at"],
        )
        for c in clubs
    ]


async def get_club(db: Database, user_id: uuid.UUID, club_id: uuid.UUID) -> Club:
    club, _ = await _visible(db, club_id, user_id)
    return (await _to_clubs(db, [club], user_id))[0]


def _after(cursor: Cursor, field: str) -> Document:
    try:
        stamp = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {"$or": [{field: {"$lt": stamp}}, {field: stamp, "_id": {"$lt": last_id}}]}


async def list_clubs(
    db: Database,
    user_id: uuid.UUID,
    page: PageParams,
    *,
    q: str | None = None,
    club_type: str | None = None,
    interest: str | None = None,
    county_id: uuid.UUID | None = None,
    mine: bool = False,
) -> ClubPage:
    """Public clubs and the clubs the caller is in; with `mine`, only the latter. Private clubs
    are never listed for people who are not in them."""
    my_ids = await db[GROUP_MEMBERS].distinct("group_id", {"user_id": user_id})
    clauses: list[Document] = [{"kind": "club"}]
    clauses.append(
        {"_id": {"$in": my_ids}}
        if mine
        else {"$or": [{"club_type": {"$ne": "private"}}, {"_id": {"$in": my_ids}}]}
    )
    if club_type:
        clauses.append({"club_type": club_type})
    if interest:
        clauses.append({"interest": interest})
    if county_id:
        clauses.append({"county_id": county_id})
    wanted = normalize(q) if q else None
    if wanted:
        clauses.append({"name_normalized": {"$regex": re.escape(wanted)}})
    if page.cursor:
        clauses.append(_after(page.cursor, "created_at"))
    rows = (
        await db[GROUPS]
        .find({"$and": clauses})
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return ClubPage(items=await _to_clubs(db, rows, user_id), next_cursor=next_cursor)


# --- creating and editing -----------------------------------------------------------------------


async def _check_county(db: Database, county_id: uuid.UUID) -> None:
    found = await db[m.AREAS].find_one(
        {"_id": county_id, "kind": "county", "status": "active"}, {"_id": 1}
    )
    if found is None:
        raise _invalid("county_id", "not_found")


async def create_club(db: Database, user_id: uuid.UUID, body: ClubCreate) -> Club:
    await safety.check_new_club(db, user_id)
    if body.county_id is not None:
        await _check_county(db, body.county_id)
    stamp = _now()
    club_id = uuid.uuid4()
    doc: Document = {
        "_id": club_id,
        "kind": "club",
        "organizer_id": user_id,
        "name": body.name,
        "name_normalized": normalize(body.name),
        "plan_id": None,
        "trail_id": None,
        "start_at": None,
        "meeting_point": None,
        "notes": None,
        "description": body.description,
        "club_type": body.club_type,
        "interest": body.interest if body.club_type == "activity" else None,
        "county_id": body.county_id if body.club_type == "region" else None,
        "rules": body.rules,
        "banned_user_ids": [],
        "member_count": 1,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[GROUPS].insert_one(doc)
    await db[GROUP_MEMBERS].insert_one(
        {
            "_id": uuid.uuid4(), "group_id": club_id, "user_id": user_id, "role": "organizer",
            "rsvp": None, "joined_at": stamp, "rules_accepted_at": stamp,
        }
    )  # fmt: skip
    return (await _to_clubs(db, [doc], user_id))[0]


async def update_club(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, patch: ClubPatch
) -> Club:
    club, _ = await _admin(db, club_id, user_id)
    changes: Document = {}
    fields = patch.model_fields_set
    if "name" in fields and patch.name is not None:
        changes["name"] = patch.name
        changes["name_normalized"] = normalize(patch.name)
    if "description" in fields and patch.description is not None:
        changes["description"] = patch.description
    if "rules" in fields and patch.rules is not None:
        changes["rules"] = patch.rules
    if "interest" in fields and patch.interest is not None:
        if club["club_type"] != "activity":
            raise _invalid("interest", "not_allowed")
        changes["interest"] = patch.interest
    if "county_id" in fields and patch.county_id is not None:
        if club["club_type"] != "region":
            raise _invalid("county_id", "not_allowed")
        await _check_county(db, patch.county_id)
        changes["county_id"] = patch.county_id
    if changes:
        changes["updated_at"] = _now()
        await db[GROUPS].update_one({"_id": club_id}, {"$set": changes})
        club = await _club(db, club_id)
    return (await _to_clubs(db, [club], user_id))[0]


async def delete_club(db: Database, user_id: uuid.UUID, club_id: uuid.UUID) -> None:
    from montaro_api.modules.groups.service import delete_group  # noqa: PLC0415

    await _admin(db, club_id, user_id)
    await delete_group(db, club_id)


# --- joining and leaving ------------------------------------------------------------------------


async def create_invite(db: Database, user_id: uuid.UUID, club_id: uuid.UUID) -> InviteOut:
    """A link valid for 7 days, for admins and moderators; only its hash is stored."""
    await _staff(db, club_id, user_id)
    token = new_token()
    stamp = _now()
    expires_at = stamp + INVITE_TTL
    await db[GROUP_INVITES].insert_one(
        {
            "_id": uuid.uuid4(), "group_id": club_id, "created_by": user_id,
            "token_hash": token_hash(token), "created_at": stamp, "expires_at": expires_at,
        }
    )  # fmt: skip
    return InviteOut(invite_url=invite_url(token), expires_at=expires_at)


async def _invite_club(db: Database, token: str, club_id: uuid.UUID | None = None) -> Document:
    invite = await db[GROUP_INVITES].find_one({"token_hash": token_hash(token)})
    if invite is None or (club_id is not None and invite["group_id"] != club_id):
        raise _not_found("Invitation")
    if invite["expires_at"] <= m.now():
        raise AppError("invite_expired", 410, "The invitation has expired.")
    return await _club(db, invite["group_id"])


async def preview_invitation(db: Database, user_id: uuid.UUID, token: str) -> Club:
    """The club behind an invitation, so that the rules can be read before joining."""
    club = await _invite_club(db, token)
    return (await _to_clubs(db, [club], user_id))[0]


async def join(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID | None, body: JoinIn
) -> Club:
    """Joins a public club, or a private one with an invitation. A club with rules needs
    `accept_rules`; a person removed with a ban cannot come back."""
    if club_id is None:
        if not body.token:
            raise _invalid("token", "required")
        club = await _invite_club(db, body.token)
    elif body.token:
        club = await _invite_club(db, body.token, club_id)
    else:
        club = await _club(db, club_id)
        if club["club_type"] == "private" and await _membership(db, club["_id"], user_id) is None:
            raise _not_found()
    club_id = club["_id"]
    if await _membership(db, club_id, user_id) is not None:
        return (await _to_clubs(db, [club], user_id))[0]
    await safety.require_may_post(db, user_id)
    if user_id in club.get("banned_user_ids", []):
        raise AppError("banned_from_club", 403, "You cannot join this club.")
    if club.get("rules") and not body.accept_rules:
        raise AppError(
            "club_rules_not_accepted", 422, "Accept the rules of the club first.",
            {"fields": [{"field": "accept_rules", "issue": "required"}]},
        )  # fmt: skip
    taken = await db[GROUPS].update_one(
        {"_id": club_id, "member_count": {"$lt": MAX_CLUB_MEMBERS}}, {"$inc": {"member_count": 1}}
    )
    if taken.matched_count == 0:
        raise AppError(
            "club_full", 422, f"The club has {MAX_CLUB_MEMBERS} members.",
            {"limit": MAX_CLUB_MEMBERS},
        )  # fmt: skip
    stamp = _now()
    try:
        await db[GROUP_MEMBERS].insert_one(
            {
                "_id": uuid.uuid4(), "group_id": club_id, "user_id": user_id, "role": "member",
                "rsvp": None, "joined_at": stamp,
                "rules_accepted_at": stamp if club.get("rules") else None,
            }
        )  # fmt: skip
    except DuplicateKeyError:
        await db[GROUPS].update_one({"_id": club_id}, {"$inc": {"member_count": -1}})
    except Exception:
        await db[GROUPS].update_one({"_id": club_id}, {"$inc": {"member_count": -1}})
        raise
    return await get_club(db, user_id, club_id)


async def remove_member(
    db: Database, caller_id: uuid.UUID, club_id: uuid.UUID, target_id: uuid.UUID, ban: bool
) -> None:
    """A person leaves; an admin removes anyone but themselves; a moderator removes plain
    members. `ban` keeps the removed person from joining again. The admin leaves by handing the
    club over (`PUT .../role` with `admin`) or by deleting it."""
    _, mine = await _member(db, club_id, caller_id)
    target = await _membership(db, club_id, target_id)
    if target is None:
        raise _not_found("Member")
    if target_id == caller_id:
        if target["role"] == "organizer":
            raise AppError(
                "admin_cannot_leave", 422, "The admin hands the club over or deletes it."
            )
        ban = False
    elif mine["role"] == "member" or (
        mine["role"] == "guide" and target["role"] != "member"
    ) or target["role"] == "organizer":
        raise _forbidden()
    removed = await db[GROUP_MEMBERS].delete_one({"_id": target["_id"]})
    if removed.deleted_count:
        update: Document = {"$inc": {"member_count": -1}}
        if ban:
            update["$addToSet"] = {"banned_user_ids": target_id}
        await db[GROUPS].update_one({"_id": club_id}, update)


async def set_role(
    db: Database, caller_id: uuid.UUID, club_id: uuid.UUID, target_id: uuid.UUID, role: str
) -> Member:
    """The admin makes a member a moderator, or the other way round; `admin` hands the club
    over: the target becomes the admin and the caller a moderator."""
    await _admin(db, club_id, caller_id)
    target = await _membership(db, club_id, target_id)
    if target is None:
        raise _not_found("Member")
    if target_id == caller_id:
        raise _invalid("role", "own_role")
    if role == "admin":
        await db[GROUP_MEMBERS].update_one(
            {"group_id": club_id, "user_id": caller_id}, {"$set": {"role": "guide"}}
        )
        await db[GROUPS].update_one(
            {"_id": club_id}, {"$set": {"organizer_id": target_id, "updated_at": _now()}}
        )
    await db[GROUP_MEMBERS].update_one(
        {"_id": target["_id"]}, {"$set": {"role": STORED_ROLE[role]}}
    )
    users = await posts_service._authors(db, {target_id})
    return Member(
        user=posts_service._author(users, target_id), role=role, joined_at=target["joined_at"]  # type: ignore[arg-type]
    )


async def hand_over_club(db: Database, club: Document, leaving_id: uuid.UUID) -> bool:
    """When the admin's account is deleted: the oldest moderator, else the oldest member,
    becomes the admin and the club stays. False when nobody else is in the club."""
    others: Document = {"group_id": club["_id"], "user_id": {"$ne": leaving_id}}
    guide = await db[GROUP_MEMBERS].find_one({**others, "role": "guide"}, sort=[("joined_at", 1)])
    successor = guide or await db[GROUP_MEMBERS].find_one(others, sort=[("joined_at", 1)])
    if successor is None:
        return False
    chosen = successor
    await db[GROUP_MEMBERS].update_one({"_id": chosen["_id"]}, {"$set": {"role": "organizer"}})
    await db[GROUPS].update_one(
        {"_id": club["_id"]}, {"$set": {"organizer_id": chosen["user_id"], "updated_at": _now()}}
    )
    return True


async def list_members(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, page: PageParams
) -> MemberPage:
    await _member(db, club_id, user_id)
    clauses: list[Document] = [{"group_id": club_id}]
    blocked = await safety.blocked_between(db, user_id)
    if blocked:
        clauses.append({"user_id": {"$nin": blocked}})
    if page.cursor:
        clauses.append(_after(page.cursor, "joined_at"))
    rows = (
        await db[GROUP_MEMBERS]
        .find({"$and": clauses})
        .sort([("joined_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    users = await posts_service._authors(db, {r["user_id"] for r in rows})
    items = [
        Member(
            user=posts_service._author(users, r["user_id"]),
            role=API_ROLE[r["role"]],  # type: ignore[arg-type]
            joined_at=r["joined_at"],
        )
        for r in rows
    ]
    next_cursor = encode_cursor(rows[-1]["joined_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return MemberPage(items=items, next_cursor=next_cursor)


# --- posts of the club ----------------------------------------------------------------------------


async def club_posts(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, page: PageParams, locale: str
) -> PostPage:
    """The posts made for this club (`visibility: group`), for its members only."""
    await _member(db, club_id, user_id)
    visible = await posts_service.visible_to(db, user_id)
    query = {"$and": [visible, {"visibility": "group", "group_id": club_id}]}
    return await posts_service._page(db, query, page, user_id, locale)


# --- forum ----------------------------------------------------------------------------------------


async def _topic(db: Database, club_id: uuid.UUID, topic_id: uuid.UUID, viewer: uuid.UUID) -> Document:
    topic = await db[TOPICS].find_one({"_id": topic_id, "club_id": club_id})
    if topic is None or (topic["status"] != "visible" and topic["author_id"] != viewer):
        raise _not_found("Topic")
    if await safety.is_blocked_between(db, viewer, topic["author_id"]):
        raise _not_found("Topic")
    return topic


async def _to_topics(db: Database, docs: list[Document]) -> list[Topic]:
    users = await posts_service._authors(db, {d["author_id"] for d in docs})
    return [
        Topic(
            id=d["_id"], club_id=d["club_id"], author=posts_service._author(users, d["author_id"]),
            title=d["title"], text=d["text"], pinned=d["pinned"], locked=d["locked"],
            comment_count=d["comment_count"], last_activity_at=d["last_activity_at"],
            created_at=d["created_at"],
        )
        for d in docs
    ]  # fmt: skip


async def _visible_filter(db: Database, viewer: uuid.UUID, field: str = "author_id") -> list[Document]:
    clauses: list[Document] = [
        {"$or": [{"status": "visible"}, {field: viewer}]},
    ]
    blocked = await safety.blocked_between(db, viewer)
    if blocked:
        clauses.append({field: {"$nin": blocked}})
    return clauses


async def list_topics(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, page: PageParams
) -> TopicPage:
    """Pinned topics first (on the first page), then the others by last activity."""
    await _member(db, club_id, user_id)
    base = [{"club_id": club_id}, *await _visible_filter(db, user_id)]
    pinned: list[Document] = []
    if page.cursor is None:
        pinned = (
            await db[TOPICS]
            .find({"$and": [*base, {"pinned": True}]})
            .sort([("last_activity_at", -1), ("_id", -1)])
            .to_list(None)
        )
    clauses = [*base, {"pinned": False}]
    if page.cursor:
        clauses.append(_after(page.cursor, "last_activity_at"))
    rows = (
        await db[TOPICS]
        .find({"$and": clauses})
        .sort([("last_activity_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["last_activity_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return TopicPage(items=await _to_topics(db, [*pinned, *rows]), next_cursor=next_cursor)


async def create_topic(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, body: TopicCreate
) -> Topic:
    await _member(db, club_id, user_id)
    await safety.check_new_topic(db, user_id, f"{body.title}\n{body.text}".strip())
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(), "club_id": club_id, "author_id": user_id, "title": body.title,
        "text": body.text, "pinned": False, "locked": False, "status": "visible",
        "comment_count": 0, "last_activity_at": stamp, "created_at": stamp, "updated_at": stamp,
    }  # fmt: skip
    await db[TOPICS].insert_one(doc)
    return (await _to_topics(db, [doc]))[0]


async def get_topic(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID
) -> Topic:
    await _member(db, club_id, user_id)
    return (await _to_topics(db, [await _topic(db, club_id, topic_id, user_id)]))[0]


async def update_topic(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID, patch: TopicPatch
) -> Topic:
    _, membership = await _member(db, club_id, user_id)
    topic = await _topic(db, club_id, topic_id, user_id)
    is_staff = membership["role"] in STAFF
    changes: Document = {}
    fields = patch.model_fields_set
    if ("title" in fields and patch.title is not None) or ("text" in fields and patch.text is not None):
        if topic["author_id"] != user_id:
            raise _forbidden()
        if patch.title is not None:
            changes["title"] = patch.title
        if patch.text is not None:
            changes["text"] = patch.text
    for flag in ("pinned", "locked"):
        value = getattr(patch, flag)
        if flag in fields and value is not None:
            if not is_staff:
                raise _forbidden()
            changes[flag] = value
    if changes.get("pinned") and not topic["pinned"]:
        pinned = await db[TOPICS].count_documents({"club_id": club_id, "pinned": True})
        if pinned >= MAX_PINNED:
            raise AppError(
                "too_many_pinned", 422, f"At most {MAX_PINNED} topics can be pinned.",
                {"limit": MAX_PINNED},
            )  # fmt: skip
    if changes:
        changes["updated_at"] = _now()
        await db[TOPICS].update_one({"_id": topic_id}, {"$set": changes})
        topic = {**topic, **changes}
    return (await _to_topics(db, [topic]))[0]


async def delete_topic(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID
) -> None:
    _, membership = await _member(db, club_id, user_id)
    topic = await _topic(db, club_id, topic_id, user_id)
    if topic["author_id"] != user_id and membership["role"] not in STAFF:
        raise _forbidden()
    await db[TOPIC_COMMENTS].delete_many({"topic_id": topic_id})
    await db[TOPICS].delete_one({"_id": topic_id})


async def list_topic_comments(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID, page: PageParams
) -> TopicCommentPage:
    await _member(db, club_id, user_id)
    await _topic(db, club_id, topic_id, user_id)
    clauses = [{"topic_id": topic_id}, *await _visible_filter(db, user_id)]
    if page.cursor:
        try:
            stamp = datetime.fromisoformat(str(page.cursor.k))
            last_id = uuid.UUID(page.cursor.id)
        except ValueError as exc:
            raise _invalid("cursor", "invalid") from exc
        clauses.append({"$or": [{"created_at": {"$gt": stamp}}, {"created_at": stamp, "_id": {"$gt": last_id}}]})
    rows = (
        await db[TOPIC_COMMENTS]
        .find({"$and": clauses})
        .sort([("created_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    users = await posts_service._authors(db, {r["author_id"] for r in rows})
    items = [
        TopicComment(
            id=r["_id"], topic_id=r["topic_id"], author=posts_service._author(users, r["author_id"]),
            text=r["text"], created_at=r["created_at"],
        )
        for r in rows
    ]  # fmt: skip
    next_cursor = encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return TopicCommentPage(items=items, next_cursor=next_cursor)


async def add_topic_comment(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID, body: CommentIn
) -> TopicComment:
    await _member(db, club_id, user_id)
    topic = await _topic(db, club_id, topic_id, user_id)
    if topic["status"] != "visible":
        raise _not_found("Topic")
    if topic["locked"]:
        raise AppError("topic_locked", 422, "This topic is closed for comments.")
    await safety.check_new_topic_comment(db, user_id, body.text)
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(), "topic_id": topic_id, "club_id": club_id, "author_id": user_id,
        "text": body.text, "status": "visible", "created_at": stamp,
    }  # fmt: skip
    await db[TOPIC_COMMENTS].insert_one(doc)
    await db[TOPICS].update_one(
        {"_id": topic_id}, {"$inc": {"comment_count": 1}, "$set": {"last_activity_at": stamp}}
    )
    users = await posts_service._authors(db, {user_id})
    return TopicComment(
        id=doc["_id"], topic_id=topic_id, author=posts_service._author(users, user_id),
        text=doc["text"], created_at=stamp,
    )  # fmt: skip


async def delete_topic_comment(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, topic_id: uuid.UUID, comment_id: uuid.UUID
) -> None:
    _, membership = await _member(db, club_id, user_id)
    comment = await db[TOPIC_COMMENTS].find_one(
        {"_id": comment_id, "topic_id": topic_id, "club_id": club_id}
    )
    if comment is None:
        raise _not_found("Comment")
    if comment["author_id"] != user_id and membership["role"] not in STAFF:
        raise _forbidden()
    removed = await db[TOPIC_COMMENTS].delete_one({"_id": comment_id})
    if removed.deleted_count:
        await db[TOPICS].update_one(
            {"_id": topic_id, "comment_count": {"$gt": 0}}, {"$inc": {"comment_count": -1}}
        )


# --- events ---------------------------------------------------------------------------------------


async def _links(
    db: Database, docs: list[Document], locale: str
) -> tuple[dict[uuid.UUID, LinkRef], dict[uuid.UUID, LinkRef]]:
    trail_ids = [d["trail_id"] for d in docs if d.get("trail_id")]
    event_ids = [d["event_id"] for d in docs if d.get("event_id")]
    trails = {
        t["_id"]: LinkRef(id=t["_id"], name=trail_name(t, locale), slug=t.get("slug"))
        async for t in db[m.TRAILS].find({"_id": {"$in": trail_ids}})
    } if trail_ids else {}
    events = {
        e["_id"]: LinkRef(id=e["_id"], name=e.get("title"))
        async for e in db["events"].find({"_id": {"$in": event_ids}}, {"title": 1})
    } if event_ids else {}
    return trails, events


async def _to_events(
    db: Database, docs: list[Document], viewer: uuid.UUID, locale: str
) -> list[ClubEvent]:
    trails, events = await _links(db, docs, locale)
    ids = [d["_id"] for d in docs]
    going: dict[uuid.UUID, int] = {}
    maybe: dict[uuid.UUID, int] = {}
    mine: dict[uuid.UUID, str] = {}
    async for r in db[CLUB_EVENT_RSVPS].find({"event_id": {"$in": ids}}):
        if r["status"] == "going":
            going[r["event_id"]] = going.get(r["event_id"], 0) + 1
        elif r["status"] == "maybe":
            maybe[r["event_id"]] = maybe.get(r["event_id"], 0) + 1
        if r["user_id"] == viewer:
            mine[r["event_id"]] = r["status"]
    users = await posts_service._authors(db, {d["created_by"] for d in docs})
    return [
        ClubEvent(
            id=d["_id"], club_id=d["club_id"], title=d["title"], starts_at=d["starts_at"],
            place_name=d.get("place_name"), description=d.get("description"),
            trail=trails.get(d["trail_id"]) if d.get("trail_id") else None,
            event=events.get(d["event_id"]) if d.get("event_id") else None,
            plan_id=d.get("plan_id") if d["created_by"] == viewer else None,
            created_by=posts_service._author(users, d["created_by"]),
            going_count=going.get(d["_id"], 0), maybe_count=maybe.get(d["_id"], 0),
            my_rsvp=mine.get(d["_id"]),  # type: ignore[arg-type]
        )
        for d in docs
    ]  # fmt: skip


async def list_events(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, locale: str
) -> ClubEventPage:
    """The events of the club that have not ended a day ago, soonest first."""
    await _member(db, club_id, user_id)
    since = _now() - timedelta(days=1)
    rows = (
        await db[CLUB_EVENTS]
        .find({"club_id": club_id, "starts_at": {"$gte": since}})
        .sort([("starts_at", 1), ("_id", 1)])
        .limit(100)
        .to_list(None)
    )
    return ClubEventPage(items=await _to_events(db, rows, user_id, locale), next_cursor=None)


async def create_event(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, body: EventCreate, locale: str
) -> ClubEvent:
    """Only admins and moderators create events. A linked trail must exist, a linked event must
    be an approved, visible event of `/events`, and a plan must be the creator's own."""
    await _staff(db, club_id, user_id)
    await safety.require_may_post(db, user_id)
    if body.starts_at <= datetime.now(UTC):
        raise _invalid("starts_at", "in_the_past")
    if body.trail_id and await db[m.TRAILS].find_one({"_id": body.trail_id}, {"_id": 1}) is None:
        raise _invalid("trail_id", "not_found")
    if body.event_id and await db["events"].find_one(
        {"_id": body.event_id, "status": "approved", "hidden": {"$ne": True}}, {"_id": 1}
    ) is None:
        raise _invalid("event_id", "not_found")
    if body.plan_id and await db[PLANS].find_one(
        {"_id": body.plan_id, "user_id": user_id}, {"_id": 1}
    ) is None:
        raise _invalid("plan_id", "not_found")
    doc: Document = {
        "_id": uuid.uuid4(), "club_id": club_id, "created_by": user_id, "title": body.title,
        "starts_at": body.starts_at, "place_name": body.place_name, "description": body.description,
        "trail_id": body.trail_id, "event_id": body.event_id, "plan_id": body.plan_id,
        "created_at": _now(),
    }  # fmt: skip
    await db[CLUB_EVENTS].insert_one(doc)
    return (await _to_events(db, [doc], user_id, locale))[0]


async def delete_event(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, event_id: uuid.UUID
) -> None:
    await _staff(db, club_id, user_id)
    removed = await db[CLUB_EVENTS].delete_one({"_id": event_id, "club_id": club_id})
    if removed.deleted_count == 0:
        raise _not_found("Event")
    await db[CLUB_EVENT_RSVPS].delete_many({"event_id": event_id})


async def set_event_rsvp(
    db: Database, user_id: uuid.UUID, club_id: uuid.UUID, event_id: uuid.UUID, status: str,
    locale: str,
) -> ClubEvent:
    await _member(db, club_id, user_id)
    event = await db[CLUB_EVENTS].find_one({"_id": event_id, "club_id": club_id})
    if event is None:
        raise _not_found("Event")
    await db[CLUB_EVENT_RSVPS].update_one(
        {"event_id": event_id, "user_id": user_id},
        {
            "$set": {"status": status},
            "$setOnInsert": {"_id": uuid.uuid4(), "club_id": club_id, "created_at": _now()},
        },
        upsert=True,
    )
    return (await _to_events(db, [event], user_id, locale))[0]


# --- account -------------------------------------------------------------------------------------


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    """Topics, comments and answers of the person go with the account; the clubs they run are
    handed over by `groups.delete` before this runs, and their memberships are removed there."""
    for topic_id in await db[TOPICS].distinct("_id", {"author_id": user_id}):
        await db[TOPIC_COMMENTS].delete_many({"topic_id": topic_id})
    await db[TOPICS].delete_many({"author_id": user_id})
    async for comment in db[TOPIC_COMMENTS].find({"author_id": user_id}):
        removed = await db[TOPIC_COMMENTS].delete_one({"_id": comment["_id"]})
        if removed.deleted_count:
            await db[TOPICS].update_one(
                {"_id": comment["topic_id"], "comment_count": {"$gt": 0}},
                {"$inc": {"comment_count": -1}},
            )
    await db[CLUB_EVENT_RSVPS].delete_many({"user_id": user_id})
    await db[CLUB_EVENTS].update_many({"plan_id": {"$ne": None}, "created_by": user_id}, {"$set": {"plan_id": None}})


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The person's own topics, comments and answers; never other people's text."""
    return {
        "topics": [
            {"id": str(t["_id"]), "club_id": str(t["club_id"]), "title": t["title"],
             "text": t["text"], "created_at": t["created_at"].isoformat()}
            async for t in db[TOPICS].find({"author_id": user_id})
        ],  # fmt: skip
        "comments": [
            {"id": str(c["_id"]), "topic_id": str(c["topic_id"]), "text": c["text"],
             "created_at": c["created_at"].isoformat()}
            async for c in db[TOPIC_COMMENTS].find({"author_id": user_id})
        ],  # fmt: skip
        "event_answers": [
            {"event_id": str(r["event_id"]), "status": r["status"]}
            async for r in db[CLUB_EVENT_RSVPS].find({"user_id": user_id})
        ],
    }
