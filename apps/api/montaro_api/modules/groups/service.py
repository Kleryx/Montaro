"""Group tours: creation, invitations, membership, RSVP, checkpoints and roll calls.

Access: every endpoint of a group answers `403 not_a_member` to someone who is not in it. Editing
the group, its invitations and its checkpoints are for the organizer; roll calls are taken by the
organizer or a guide. Members see the plan and the trail of the group through the group only, even
when the organizer's plan is private, and only each other's display names. Nothing here shares a
position: the meeting point and the checkpoints are places the organizer typed in.
"""

import base64
import hashlib
import secrets
import uuid
from datetime import datetime

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.community.clubs_schema import (
    CLUB_EVENT_RSVPS,
    CLUB_EVENTS,
    TOPIC_COMMENTS,
    TOPICS,
)
from montaro_api.modules.groups.schema import (
    GROUP_CHECKPOINTS,
    GROUP_INVITES,
    GROUP_MEMBERS,
    GROUP_ROLL_CALLS,
    GROUPS,
    INVITE_TTL,
    MAX_MEMBERS,
)
from montaro_api.modules.groups.schemas import (
    Checkpoint,
    CheckpointsIn,
    Group,
    GroupCreate,
    GroupPage,
    GroupPatch,
    InviteCreated,
    MeetingPoint,
    Member,
    RollCall,
    RollCallIn,
)
from montaro_api.modules.entitlements.service import public_badges
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import to_summary as plan_summary
from montaro_api.modules.trails.service import summaries as trail_summaries


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def new_token() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def invite_url(token: str) -> str:
    return f"{get_settings().web_url.rstrip('/')}/groups/join?token={token}"


def _not_found(what: str = "Group") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _not_a_member() -> AppError:
    return AppError("not_a_member", 403, "You are not a member of this group.")


def _forbidden() -> AppError:
    return AppError("forbidden", 403, "Only the organizer can do this.")


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )


# --- access -------------------------------------------------------------------------------------


async def load_group(db: Database, group_id: uuid.UUID) -> Document:
    # A club (#1338) lives in the same collection but is not a tour: it has its own routes.
    group = await db[GROUPS].find_one({"_id": group_id, "kind": {"$ne": "club"}})
    if group is None:
        raise _not_found()
    return group


async def member_of(
    db: Database, group_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Document, Document]:
    """The group and the caller's membership; `404` if the group does not exist, `403
    not_a_member` if the caller is not in it."""
    group = await load_group(db, group_id)
    membership = await db[GROUP_MEMBERS].find_one({"group_id": group_id, "user_id": user_id})
    if membership is None:
        raise _not_a_member()
    return group, membership


async def organizer_of(
    db: Database, group_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Document, Document]:
    group, membership = await member_of(db, group_id, user_id)
    if membership["role"] != "organizer":
        raise _forbidden()
    return group, membership


# --- reading ------------------------------------------------------------------------------------


async def build_groups(db: Database, groups: list[Document], locale: str) -> list[Group]:
    """`Group` for each document, with the members, checkpoints, plan and trail loaded in one
    query each for the whole list."""
    if not groups:
        return []
    ids = [g["_id"] for g in groups]
    members = (
        await db[GROUP_MEMBERS]
        .find({"group_id": {"$in": ids}})
        .sort([("joined_at", 1), ("_id", 1)])
        .to_list(None)
    )
    names = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find(
            {"_id": {"$in": list({x["user_id"] for x in members})}}, {"display_name": 1}
        )
    }
    badges = await public_badges(db, {x["user_id"] for x in members})
    checkpoints = (
        await db[GROUP_CHECKPOINTS]
        .find({"group_id": {"$in": ids}})
        .sort([("order", 1), ("_id", 1)])
        .to_list(None)
    )
    plan_ids = [g["plan_id"] for g in groups if g["plan_id"]]
    plans = {
        p["_id"]: plan_summary(p)
        async for p in db[PLANS].find({"_id": {"$in": plan_ids}}, {"waypoints": 0, "geometry": 0})
    }
    trail_ids = [g["trail_id"] for g in groups if g["trail_id"]]
    trail_docs = (
        await db[m.TRAILS]
        .find({"_id": {"$in": trail_ids}, "status": {"$ne": "hidden"}}, {"geom": 0, "tags": 0})
        .to_list(None)
    )
    trails = {t.id: t for t in await trail_summaries(db, trail_docs, locale)}

    result = []
    for group in groups:
        mine = [x for x in members if x["group_id"] == group["_id"]]
        # The organizer first, then in the order people joined.
        mine.sort(key=lambda x: x["role"] != "organizer")
        point = group["meeting_point"]
        result.append(
            Group(
                id=group["_id"],
                name=group["name"],
                start_at=group["start_at"],
                meeting_point=MeetingPoint(**point) if point else None,
                notes=group["notes"],
                plan=plans.get(group["plan_id"]) if group["plan_id"] else None,
                trail=trails.get(str(group["trail_id"])) if group["trail_id"] else None,
                members=[
                    Member(
                        user_id=x["user_id"],
                        display_name=names.get(x["user_id"], ""),
                        badge=badges.get(x["user_id"]),
                        role=x["role"],
                        rsvp=x["rsvp"],
                    )
                    for x in mine
                ],
                checkpoints=[
                    Checkpoint(
                        id=c["_id"], name=c["name"], lon=c["lon"], lat=c["lat"], order=c["order"]
                    )
                    for c in checkpoints
                    if c["group_id"] == group["_id"]
                ],
            )
        )
    return result


async def get(db: Database, group_id: uuid.UUID, user_id: uuid.UUID, locale: str) -> Group:
    group, _ = await member_of(db, group_id, user_id)
    return (await build_groups(db, [group], locale))[0]


def _after(cursor: Cursor) -> Document:
    try:
        start_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {
        "$or": [{"start_at": {"$lt": start_at}}, {"start_at": start_at, "_id": {"$lt": last_id}}]
    }


async def list_groups(db: Database, user_id: uuid.UUID, page: PageParams, locale: str) -> GroupPage:
    """The groups the user is in, latest start first."""
    group_ids = await db[GROUP_MEMBERS].distinct("group_id", {"user_id": user_id})
    query: Document = {"_id": {"$in": group_ids}, "kind": {"$ne": "club"}}
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows = (
        await db[GROUPS]
        .find(query)
        .sort([("start_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["start_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return GroupPage(items=await build_groups(db, rows, locale), next_cursor=next_cursor)


# --- creating and editing -----------------------------------------------------------------------


async def _check_plan_and_trail(
    db: Database, user_id: uuid.UUID, plan_id: uuid.UUID | None, trail_id: uuid.UUID | None
) -> None:
    """The plan must be one of the organizer's; the trail must exist and not be hidden."""
    if (
        plan_id is not None
        and await db[PLANS].find_one({"_id": plan_id, "user_id": user_id}, {"_id": 1}) is None
    ):
        raise _not_found("Plan")
    if (
        trail_id is not None
        and await db[m.TRAILS].find_one({"_id": trail_id, "status": {"$ne": "hidden"}}, {"_id": 1})
        is None
    ):
        raise _not_found("Trail")


def _point(point: MeetingPoint | None) -> Document | None:
    return None if point is None else {"lon": point.lon, "lat": point.lat, "label": point.label}


async def create(db: Database, user_id: uuid.UUID, payload: GroupCreate, locale: str) -> Group:
    await _check_plan_and_trail(db, user_id, payload.plan_id, payload.trail_id)
    stamp = _now()
    group: Document = {
        "_id": uuid.uuid4(),
        "organizer_id": user_id,
        "name": payload.name,
        "plan_id": payload.plan_id,
        "trail_id": payload.trail_id,
        "start_at": payload.start_at,
        "meeting_point": _point(payload.meeting_point),
        "notes": payload.notes,
        "member_count": 1,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[GROUPS].insert_one(group)
    await db[GROUP_MEMBERS].insert_one(
        {
            "_id": uuid.uuid4(),
            "group_id": group["_id"],
            "user_id": user_id,
            "role": "organizer",
            "rsvp": None,
            "joined_at": stamp,
        }
    )
    return (await build_groups(db, [group], locale))[0]


async def update(
    db: Database, user_id: uuid.UUID, group_id: uuid.UUID, patch: GroupPatch, locale: str
) -> Group:
    group, _ = await organizer_of(db, group_id, user_id)
    sent = patch.model_fields_set
    await _check_plan_and_trail(
        db,
        user_id,
        patch.plan_id if "plan_id" in sent else None,
        patch.trail_id if "trail_id" in sent else None,
    )
    changes: Document = {}
    for field in ("name", "plan_id", "trail_id", "start_at", "notes"):
        if field in sent:
            changes[field] = getattr(patch, field)
    if "meeting_point" in sent:
        changes["meeting_point"] = _point(patch.meeting_point)
    if changes:
        changes = {**m.touch(changes), "updated_at": _now()}
        await db[GROUPS].update_one({"_id": group_id}, {"$set": changes})
        group.update(changes)
    return (await build_groups(db, [group], locale))[0]


async def delete_group(db: Database, group_id: uuid.UUID) -> None:
    """Removes the group with everything that hangs from it (the former `ON DELETE CASCADE`)."""
    await db[GROUPS].delete_one({"_id": group_id})
    for collection in (GROUP_MEMBERS, GROUP_INVITES, GROUP_CHECKPOINTS, GROUP_ROLL_CALLS):
        await db[collection].delete_many({"group_id": group_id})
    # What hangs from a club (#1338): the forum and the events.
    for collection in (TOPICS, TOPIC_COMMENTS, CLUB_EVENTS, CLUB_EVENT_RSVPS):
        await db[collection].delete_many({"club_id": group_id})


async def delete(db: Database, user_id: uuid.UUID, group_id: uuid.UUID) -> None:
    await organizer_of(db, group_id, user_id)
    await delete_group(db, group_id)


# --- invitations and membership -----------------------------------------------------------------


async def create_invite(db: Database, user_id: uuid.UUID, group_id: uuid.UUID) -> InviteCreated:
    """A link valid for 7 days. Only its hash is stored; it can be used by several people until
    it expires or the group is full."""
    await organizer_of(db, group_id, user_id)
    token = new_token()
    stamp = _now()
    expires_at = stamp + INVITE_TTL
    await db[GROUP_INVITES].insert_one(
        {
            "_id": uuid.uuid4(),
            "group_id": group_id,
            "created_by": user_id,
            "token_hash": token_hash(token),
            "created_at": stamp,
            "expires_at": expires_at,
        }
    )
    return InviteCreated(invite_url=invite_url(token), expires_at=expires_at)


async def join(db: Database, user_id: uuid.UUID, token: str, locale: str) -> Group:
    invite = await db[GROUP_INVITES].find_one({"token_hash": token_hash(token)})
    if invite is None:
        raise _not_found("Invitation")
    if invite["expires_at"] <= m.now():
        raise AppError("invite_expired", 410, "The invitation has expired.")
    group_id = invite["group_id"]
    group = await load_group(db, group_id)
    already = await db[GROUP_MEMBERS].find_one(
        {"group_id": group_id, "user_id": user_id}, {"_id": 1}
    )
    if already is None:
        # The counter is raised first and only below the limit, so two people joining at once
        # cannot both take the last place.
        taken = await db[GROUPS].update_one(
            {"_id": group_id, "member_count": {"$lt": MAX_MEMBERS}}, {"$inc": {"member_count": 1}}
        )
        if taken.matched_count == 0:
            raise AppError(
                "group_full", 422, f"The group has {MAX_MEMBERS} members.", {"limit": MAX_MEMBERS}
            )
        try:
            await db[GROUP_MEMBERS].insert_one(
                {
                    "_id": uuid.uuid4(),
                    "group_id": group_id,
                    "user_id": user_id,
                    "role": "member",
                    "rsvp": None,
                    "joined_at": _now(),
                }
            )
        except DuplicateKeyError:
            # The same person joined twice at once: they are in, give the place back.
            await db[GROUPS].update_one({"_id": group_id}, {"$inc": {"member_count": -1}})
        except Exception:
            await db[GROUPS].update_one({"_id": group_id}, {"$inc": {"member_count": -1}})
            raise
    return (await build_groups(db, [group], locale))[0]


async def set_rsvp(
    db: Database, user_id: uuid.UUID, group_id: uuid.UUID, status: str, locale: str
) -> Group:
    group, _ = await member_of(db, group_id, user_id)
    await db[GROUP_MEMBERS].update_one(
        {"group_id": group_id, "user_id": user_id}, {"$set": {"rsvp": status}}
    )
    return (await build_groups(db, [group], locale))[0]


async def remove_member(
    db: Database, caller_id: uuid.UUID, group_id: uuid.UUID, target_id: uuid.UUID
) -> None:
    """The organizer removes anyone but themselves; a member removes only themselves. The
    organizer leaves by deleting the group."""
    _, membership = await member_of(db, group_id, caller_id)
    if target_id != caller_id and membership["role"] != "organizer":
        raise _forbidden()
    target = await db[GROUP_MEMBERS].find_one({"group_id": group_id, "user_id": target_id})
    if target is None:
        raise _not_found("Member")
    if target["role"] == "organizer":
        raise AppError("organizer_cannot_leave", 422, "The organizer leaves by deleting the group.")
    removed = await db[GROUP_MEMBERS].delete_one({"_id": target["_id"]})
    if removed.deleted_count:
        await db[GROUPS].update_one({"_id": group_id}, {"$inc": {"member_count": -1}})


# --- checkpoints and roll calls -----------------------------------------------------------------


async def replace_checkpoints(
    db: Database, user_id: uuid.UUID, group_id: uuid.UUID, payload: CheckpointsIn, locale: str
) -> Group:
    """Replaces the whole list; the order is the order sent. The new ones are written before the
    old ones are removed, so a reader never sees an empty list in between."""
    group, _ = await organizer_of(db, group_id, user_id)
    docs = [
        {
            "_id": uuid.uuid4(),
            "group_id": group_id,
            "name": c.name,
            "lon": c.lon,
            "lat": c.lat,
            "order": index,
        }
        for index, c in enumerate(payload.checkpoints)
    ]
    if docs:
        await db[GROUP_CHECKPOINTS].insert_many(docs)
    await db[GROUP_CHECKPOINTS].delete_many(
        {"group_id": group_id, "_id": {"$nin": [d["_id"] for d in docs]}}
    )
    return (await build_groups(db, [group], locale))[0]


def _check_roll_call_ids(payload: RollCallIn, member_ids: set[uuid.UUID]) -> None:
    for field in ("present_user_ids", "absent_user_ids"):
        ids: list[uuid.UUID] = getattr(payload, field)
        if len(set(ids)) != len(ids):
            raise _invalid(field, "duplicate")
        if not set(ids) <= member_ids:
            raise _invalid(field, "not_a_member")
    if set(payload.present_user_ids) & set(payload.absent_user_ids):
        raise _invalid("absent_user_ids", "also_present")


async def take_roll_call(
    db: Database, user_id: uuid.UUID, group_id: uuid.UUID, payload: RollCallIn
) -> RollCall:
    """Saves who was present and who was absent at a checkpoint. People in neither list stay
    unknown: nobody is marked absent by default."""
    _, membership = await member_of(db, group_id, user_id)
    if membership["role"] not in ("organizer", "guide"):
        raise AppError("forbidden", 403, "Only the organizer or a guide can take a roll call.")
    checkpoint = await db[GROUP_CHECKPOINTS].find_one(
        {"_id": payload.checkpoint_id, "group_id": group_id}
    )
    if checkpoint is None:
        raise _not_found("Checkpoint")
    member_ids = set(await db[GROUP_MEMBERS].distinct("user_id", {"group_id": group_id}))
    _check_roll_call_ids(payload, member_ids)
    doc: Document = {
        "_id": uuid.uuid4(),
        "group_id": group_id,
        "checkpoint_id": checkpoint["_id"],
        "checkpoint_name": checkpoint["name"],
        "taken_by": user_id,
        "taken_at": payload.taken_at,
        "present_user_ids": payload.present_user_ids,
        "absent_user_ids": payload.absent_user_ids,
        "created_at": _now(),
    }
    await db[GROUP_ROLL_CALLS].insert_one(doc)
    return RollCall(
        id=doc["_id"],
        checkpoint_id=doc["checkpoint_id"],
        taken_at=doc["taken_at"],
        present_user_ids=doc["present_user_ids"],
        absent_user_ids=doc["absent_user_ids"],
    )
