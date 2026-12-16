"""Friends of the community (issue #1374): requests, the list, search and suggestions.

Privacy: only people who agreed to be listed (`member_opt_ins`, "Apar în comunitate") can be found,
asked or suggested, and only a listed person can ask. A person who turned `who_can_friend` to
`nobody` can still be found but gets no new requests. Blocking (`safety.py`, #1341) ends a
friendship and deletes the requests between the two; a blocked pair is invisible to each other
here. Nothing here stores or shows a position.

A friendship lets two people write to each other (`messages.may_message`), besides the rule of
#1339. Declining, cancelling or removing deletes the
document, so the same person can ask again later; the per-day limit of `safety.check_new_friend_request`
counts the requests that still exist.
"""

import re
import uuid
from datetime import datetime
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.core.text import normalize
from montaro_api.modules.community import notifications as community_notifications
from montaro_api.modules.community import safety
from montaro_api.modules.community.friends_schema import FRIENDSHIPS, pair_key
from montaro_api.modules.community.friends_schemas import (
    FriendItem,
    FriendPage,
    FriendshipOut,
    FriendUser,
    Relation,
    SearchOut,
    Suggestion,
    SuggestionsOut,
)
from montaro_api.modules.community.profiles_schema import PROFILES
from montaro_api.modules.community.schema import FOLLOWS
from montaro_api.modules.community.schemas import Author
from montaro_api.modules.privacy.schema import MEMBER_OPT_INS

SEARCH_LIMIT = 20
SUGGESTION_LIMIT = 20
# At most this many candidates are read from each source of suggestions.
CANDIDATE_CAP = 500

# Letters that may carry Romanian diacritics, for a search that ignores them.
_FOLDED = {"a": "aăâ", "i": "iî", "s": "sșş", "t": "tțţ"}


def _ms(value: datetime) -> datetime:
    return value.replace(microsecond=value.microsecond // 1000 * 1000)


def _millis(value: datetime) -> int:
    return int(value.timestamp() * 1000)


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


def _not_found(what: str = "Person") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


# --- people -----------------------------------------------------------------------------------


async def _is_listed(db: Database, user_id: uuid.UUID) -> bool:
    return await db[MEMBER_OPT_INS].find_one({"_id": user_id}, {"_id": 1}) is not None


async def _require_listed(db: Database, user_id: uuid.UUID) -> None:
    """Asking and searching show the person to others, so they need the opt-in themselves."""
    if not await _is_listed(db, user_id):
        raise AppError(
            "not_listed", 403, "Turn on “Appear in the community” to use friends."
        )  # fmt: skip


async def _target(db: Database, viewer_id: uuid.UUID, target_id: uuid.UUID) -> Document:
    """An active, listed person who is not blocked in either direction, else a plain 404."""
    user = await db[m.USERS].find_one(
        {"_id": target_id, "deleted_at": None}, {"display_name": 1, "avatar": 1}
    )
    if (
        user is None
        or target_id == viewer_id
        or not await _is_listed(db, target_id)
        or await safety.is_blocked_between(db, viewer_id, target_id)
    ):
        raise _not_found()
    return user


async def _who_can_friend(db: Database, user_id: uuid.UUID) -> str:
    profile = await db[PROFILES].find_one({"_id": user_id}, {"who_can_friend": 1})
    return str((profile or {}).get("who_can_friend", "everyone"))


async def _people(
    db: Database, ids: set[uuid.UUID]
) -> tuple[dict[uuid.UUID, Author], dict[uuid.UUID, str]]:
    users = {
        u["_id"]: Author(id=u["_id"], display_name=u["display_name"], avatar=u.get("avatar"))
        async for u in db[m.USERS].find(
            {"_id": {"$in": list(ids)}, "deleted_at": None}, {"display_name": 1, "avatar": 1}
        )
    }
    handles = {
        p["_id"]: p["handle"]
        async for p in db[PROFILES].find({"_id": {"$in": list(ids)}}, {"handle": 1})
    }
    return users, handles


def _other(doc: Document, user_id: uuid.UUID) -> uuid.UUID:
    first, second = doc["user_ids"]
    return second if first == user_id else first  # type: ignore[no-any-return]


def _relation(doc: Document | None, user_id: uuid.UUID) -> Relation:
    if doc is None:
        return "none"
    if doc["status"] == "accepted":
        return "friend"
    return "request_sent" if doc["requester_id"] == user_id else "request_received"


# --- requests ---------------------------------------------------------------------------------


async def send_request(db: Database, user_id: uuid.UUID, target_id: uuid.UUID) -> FriendshipOut:
    if target_id == user_id:
        raise _invalid("user_id", "invalid")
    await safety.require_not_suspended(db, user_id)
    await _require_listed(db, user_id)
    await _target(db, user_id, target_id)
    key = pair_key(user_id, target_id)
    existing = await db[FRIENDSHIPS].find_one({"pair_key": key})
    if existing is not None:
        if existing["status"] == "accepted":
            raise AppError("already_friends", 409, "You are already friends.")
        if existing["requester_id"] == user_id:
            return FriendshipOut(user_id=target_id, status="pending", requested_by_me=True)
        # The other person already asked: asking back is accepting.
        return await accept_request(db, user_id, target_id)
    if await _who_can_friend(db, target_id) == "nobody":
        raise AppError(
            "friend_requests_not_allowed", 403, "This person does not accept friend requests."
        )  # fmt: skip
    await safety.check_new_friend_request(db, user_id)
    stamp = _ms(m.now())
    try:
        await db[FRIENDSHIPS].insert_one(
            {
                "_id": uuid.uuid4(),
                "pair_key": key,
                "user_ids": [user_id, target_id],
                "requester_id": user_id,
                "addressee_id": target_id,
                "status": "pending",
                "accepted_at": None,
                "created_at": stamp,
                "updated_at": stamp,
            }
        )
    except DuplicateKeyError:  # two requests at once
        return FriendshipOut(user_id=target_id, status="pending", requested_by_me=True)
    await community_notifications.notify_friend_request(db, user_id, target_id)
    return FriendshipOut(user_id=target_id, status="pending", requested_by_me=True)


async def accept_request(db: Database, user_id: uuid.UUID, requester_id: uuid.UUID) -> FriendshipOut:
    if await safety.is_blocked_between(db, user_id, requester_id):
        raise _not_found("Request")
    stamp = _ms(m.now())
    updated = await db[FRIENDSHIPS].update_one(
        {
            "pair_key": pair_key(user_id, requester_id),
            "status": "pending",
            "requester_id": requester_id,
            "addressee_id": user_id,
        },
        {"$set": {"status": "accepted", "accepted_at": stamp, "updated_at": stamp}},
    )
    if updated.matched_count == 0:
        raise _not_found("Request")
    await community_notifications.notify_friend_accepted(db, user_id, requester_id)
    return FriendshipOut(user_id=requester_id, status="accepted", requested_by_me=False)


async def _delete(db: Database, query: Document) -> None:
    removed = await db[FRIENDSHIPS].delete_one(query)
    if removed.deleted_count == 0:
        raise _not_found("Request")


async def decline_request(db: Database, user_id: uuid.UUID, requester_id: uuid.UUID) -> None:
    await _delete(
        db,
        {"pair_key": pair_key(user_id, requester_id), "status": "pending",
         "requester_id": requester_id, "addressee_id": user_id},
    )  # fmt: skip


async def cancel_request(db: Database, user_id: uuid.UUID, target_id: uuid.UUID) -> None:
    await _delete(
        db,
        {"pair_key": pair_key(user_id, target_id), "status": "pending",
         "requester_id": user_id, "addressee_id": target_id},
    )  # fmt: skip


async def remove_friend(db: Database, user_id: uuid.UUID, friend_id: uuid.UUID) -> None:
    removed = await db[FRIENDSHIPS].delete_one(
        {"pair_key": pair_key(user_id, friend_id), "status": "accepted"}
    )
    if removed.deleted_count == 0:
        raise _not_found("Friend")


async def are_friends(db: Database, a: uuid.UUID, b: uuid.UUID) -> bool:
    found = await db[FRIENDSHIPS].find_one(
        {"pair_key": pair_key(a, b), "status": "accepted"}, {"_id": 1}
    )
    return found is not None


# --- lists ------------------------------------------------------------------------------------


def _cursor_point(k: Any, raw_id: str) -> tuple[datetime, uuid.UUID]:
    try:
        return (
            datetime.fromtimestamp(int(k) / 1000, tz=m.now().tzinfo),
            uuid.UUID(raw_id),
        )
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise _invalid("cursor", "invalid") from exc


def _matches(name: str, needle: str) -> bool:
    return needle in (normalize(name) or "")


async def _page(
    db: Database, user_id: uuid.UUID, query: Document, field: str, page: PageParams, q: str | None
) -> FriendPage:
    """Newest first by `field` (`accepted_at` or `created_at`). With a search text the people
    are filtered by name, so every row is read and the page is cut here."""
    needle = normalize(q) if q else None
    paged = dict(query)
    if page.cursor is not None:
        when, last_id = _cursor_point(page.cursor.k, page.cursor.id)
        paged["$or"] = [{field: {"$lt": when}}, {field: when, "_id": {"$lt": last_id}}]
    cursor = db[FRIENDSHIPS].find(paged).sort([(field, -1), ("_id", -1)])
    rows = await (cursor if needle else cursor.limit(page.limit + 1)).to_list(None)
    users, handles = await _people(db, {_other(r, user_id) for r in rows})
    kept = [
        r for r in rows
        if _other(r, user_id) in users
        and (not needle or _matches(users[_other(r, user_id)].display_name, needle))
    ]  # fmt: skip
    more = len(kept) > page.limit
    kept = kept[: page.limit]
    items = [
        FriendItem(
            user=users[_other(r, user_id)],
            handle=handles.get(_other(r, user_id)),
            since=r[field],
        )
        for r in kept
    ]
    next_cursor = encode_cursor(_millis(kept[-1][field]), kept[-1]["_id"]) if more else None
    return FriendPage(items=items, next_cursor=next_cursor)


async def list_friends(
    db: Database, user_id: uuid.UUID, page: PageParams, q: str | None
) -> FriendPage:
    # Blocking deletes the friendship, so no block filter is needed here.
    query: Document = {"user_ids": user_id, "status": "accepted"}
    return await _page(db, user_id, query, "accepted_at", page, q)


async def list_received(db: Database, user_id: uuid.UUID, page: PageParams) -> FriendPage:
    return await _page(
        db, user_id, {"addressee_id": user_id, "status": "pending"}, "created_at", page, None
    )


async def list_sent(db: Database, user_id: uuid.UUID, page: PageParams) -> FriendPage:
    return await _page(
        db, user_id, {"requester_id": user_id, "status": "pending"}, "created_at", page, None
    )


# --- search and suggestions -------------------------------------------------------------------


def _name_pattern(text: str) -> str:
    """A regular expression that matches the text anywhere in a name, whatever the case and the
    diacritics (`stefan` finds `Ștefan`)."""
    parts: list[str] = []
    for char in text.lower():
        group = _FOLDED.get(normalize(char) or "")
        parts.append(f"[{group}{group.upper()}]" if group else re.escape(char))
    return "".join(parts)


async def search_users(db: Database, user_id: uuid.UUID, text: str) -> SearchOut:
    """People who agreed to be listed, by part of the name or the start of the handle. Never the
    caller, people the caller blocked or who blocked the caller, or deleted accounts."""
    await _require_listed(db, user_id)
    blocked = await safety.blocked_between(db, user_id)
    by_name = await db[m.USERS].distinct(
        "_id",
        {"display_name": {"$regex": _name_pattern(text), "$options": "i"}, "deleted_at": None},
    )
    by_handle = await db[PROFILES].distinct(
        "_id", {"handle": {"$regex": f"^{re.escape(text.lower())}"}}
    )
    candidates = list({*by_name[:CANDIDATE_CAP], *by_handle[:CANDIDATE_CAP]} - {user_id, *blocked})
    listed = await db[MEMBER_OPT_INS].distinct("_id", {"_id": {"$in": candidates}})
    users, handles = await _people(db, set(listed))
    relations = {
        _other(f, user_id): f
        async for f in db[FRIENDSHIPS].find({"user_ids": user_id, "status": {"$in": ["pending", "accepted"]}})
        if _other(f, user_id) in users
    }  # fmt: skip
    closed = {
        p["_id"]
        async for p in db[PROFILES].find(
            {"_id": {"$in": list(users)}, "who_can_friend": "nobody"}, {"_id": 1}
        )
    }
    items = []
    for other in sorted(users, key=lambda i: (users[i].display_name.casefold(), str(i)))[
        :SEARCH_LIMIT
    ]:
        relation = _relation(relations.get(other), user_id)
        items.append(
            FriendUser(
                user=users[other],
                handle=handles.get(other),
                relation=relation,
                can_request=relation == "none" and other not in closed,
            )
        )
    return SearchOut(items=items)


async def suggestions(db: Database, user_id: uuid.UUID) -> SuggestionsOut:
    """Simple suggestions: people who follow each other with the caller. Listed people only; not
    friends, not already asked, not blocked, not closed to requests. Ordered by name."""
    following = set(await db[FOLLOWS].distinct("followee_id", {"follower_id": user_id}))
    followers = set(await db[FOLLOWS].distinct("follower_id", {"followee_id": user_id}))
    mutual = set(list(following & followers)[:CANDIDATE_CAP])
    candidates = mutual - {user_id}
    if not candidates:
        return SuggestionsOut(items=[])
    excluded = {*await safety.blocked_between(db, user_id)}
    async for f in db[FRIENDSHIPS].find({"user_ids": user_id}, {"user_ids": 1}):
        excluded.add(_other(f, user_id))
    candidates -= excluded
    listed = set(await db[MEMBER_OPT_INS].distinct("_id", {"_id": {"$in": list(candidates)}}))
    closed = set(
        await db[PROFILES].distinct("_id", {"_id": {"$in": list(listed)}, "who_can_friend": "nobody"})
    )
    users, handles = await _people(db, listed - closed)
    ranked = sorted(
        users,
        key=lambda i: (users[i].display_name.casefold(), str(i)),
    )[:SUGGESTION_LIMIT]
    return SuggestionsOut(
        items=[
            Suggestion(user=users[i], handle=handles.get(i), mutual_follow=True)
            for i in ranked
        ]
    )


# --- account deletion and export --------------------------------------------------------------


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    """Friendships and requests, both sent and received."""
    await db[FRIENDSHIPS].delete_many({"user_ids": user_id})


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The friends and the requests of the person, with the names they show in the community."""

    def iso(value: datetime) -> str:
        return str(value.isoformat().replace("+00:00", "Z"))

    rows = await db[FRIENDSHIPS].find({"user_ids": user_id}).sort("created_at", 1).to_list(None)
    names = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find(
            {"_id": {"$in": [_other(r, user_id) for r in rows]}}, {"display_name": 1}
        )
    }
    return {
        "friendships": [
            {
                "user_id": str(_other(r, user_id)),
                "display_name": names.get(_other(r, user_id), ""),
                "status": r["status"],
                "requested_by_me": r["requester_id"] == user_id,
                "created_at": iso(r["created_at"]),
                "accepted_at": iso(r["accepted_at"]) if r.get("accepted_at") else None,
            }
            for r in rows
        ]
    }
