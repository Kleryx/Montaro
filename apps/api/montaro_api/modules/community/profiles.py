"""The public profile and the showcase of the community (#1337).

Privacy: every active member has a profile page (owner, 16.12.2026: everyone is visible in the
community); inside it every part is private until the person turns it on. The showcase
holds at most three achievements that the person really unlocked. Recent trips are only the
person's public activity posts, which already follow the rules of an activity post (no exact
track, route delayed). There is no ranking: nothing here orders or compares people.

Blocks come from `safety.py` (#1341): a person who blocked the viewer makes the profile a plain
404; a profile the viewer blocked is shown with `blocked: true` so that it can be unblocked.
"""

import re
import uuid

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.background import together
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.achievements.catalog import CATALOG
from montaro_api.modules.achievements.schema import USER_ACHIEVEMENTS
from montaro_api.modules.community import service
from montaro_api.modules.community.profiles_schema import (
    MAX_SHOWCASE,
    PROFILES,
    SHOW_FLAGS,
)
from montaro_api.modules.community.profiles_schemas import (
    MyProfile,
    MyProfilePatch,
    ProfileSettings,
    PublicProfile,
    RegionOut,
    ShowcaseBadge,
)
from montaro_api.modules.community.safety_schema import BLOCKS
from montaro_api.modules.community.schema import FOLLOWS, POSTS
from montaro_api.modules.community.schemas import Author

RECENT_TRIPS = 5
_DEFINITIONS = {d.id: d for d in CATALOG}


def _not_found(what: str = "Profile") -> AppError:
    return service._not_found(what)


# --- the own profile ------------------------------------------------------------------------


def _slug(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (normalize(name) or "").lower()).strip("-")[:30].strip("-")
    return base if len(base) >= 2 else "membru"


async def _create_profile(db: Database, user: Document) -> Document:
    now = service._now()
    base = _slug(user["display_name"])
    for attempt in range(1, 50):
        handle = base if attempt == 1 else f"{base}-{attempt}"
        doc: Document = {
            "_id": user["_id"],
            "handle": handle,
            "bio": "",
            "region_ids": [],
            "showcase": [],
            "who_can_follow": "everyone",
            "who_can_friend": "everyone",
            **dict.fromkeys(SHOW_FLAGS, False),
            "created_at": now,
            "updated_at": now,
        }
        try:
            await db[PROFILES].insert_one(doc)
        except DuplicateKeyError:
            existing = await db[PROFILES].find_one({"_id": user["_id"]})
            if existing is not None:
                return existing  # two requests at once
            continue
        return doc
    raise AppError("handle_unavailable", 409, "Could not choose an address for the profile.")


async def _profile_of(db: Database, user_id: uuid.UUID) -> Document:
    existing = await db[PROFILES].find_one({"_id": user_id})
    if existing is not None:
        return existing
    user = await db[m.USERS].find_one({"_id": user_id, "deleted_at": None})
    if user is None:
        raise service._not_found("User")
    return await _create_profile(db, user)


async def _regions(db: Database, ids: list[uuid.UUID]) -> list[RegionOut]:
    if not ids:
        return []
    names = {
        a["_id"]: a["name"]
        async for a in db[m.AREAS].find(
            {"_id": {"$in": ids}, "kind": "massif", "status": "active"}, {"name": 1}
        )
    }
    return [RegionOut(id=i, name=names[i]) for i in ids if i in names]


def _settings(doc: Document) -> ProfileSettings:
    return ProfileSettings(
        **{flag: bool(doc[flag]) for flag in SHOW_FLAGS},
        who_can_follow=doc["who_can_follow"],
        who_can_friend=doc.get("who_can_friend", "everyone"),
    )


async def _my_profile(db: Database, user_id: uuid.UUID, doc: Document) -> MyProfile:
    return MyProfile(
        handle=doc["handle"],
        listed=True,
        bio=doc["bio"],
        regions=await _regions(db, list(doc["region_ids"])),
        showcase=list(doc["showcase"]),
        settings=_settings(doc),
    )


async def my_profile(db: Database, user_id: uuid.UUID) -> MyProfile:
    return await _my_profile(db, user_id, await _profile_of(db, user_id))


async def _unlocked(db: Database, user_id: uuid.UUID, ids: list[str]) -> dict[str, Document]:
    return {
        d["achievement_id"]: d
        async for d in db[USER_ACHIEVEMENTS].find(
            {"user_id": user_id, "achievement_id": {"$in": ids}}
        )
    }


async def update_my_profile(
    db: Database, user_id: uuid.UUID, patch: MyProfilePatch
) -> MyProfile:
    doc = await _profile_of(db, user_id)
    changes: Document = {}
    if patch.bio is not None:
        changes["bio"] = patch.bio
    if patch.region_ids is not None:
        ids = list(dict.fromkeys(patch.region_ids))
        known = {r.id for r in await _regions(db, ids)}
        if known != set(ids):
            raise service._invalid("region_ids", "unknown_region")
        changes["region_ids"] = ids
    if patch.showcase is not None:
        chosen = list(dict.fromkeys(patch.showcase))
        if len(chosen) > MAX_SHOWCASE:
            raise service._invalid("showcase", "too_many")
        unlocked = await _unlocked(db, user_id, chosen)
        if any(i not in _DEFINITIONS or i not in unlocked for i in chosen):
            raise service._invalid("showcase", "not_unlocked")
        changes["showcase"] = chosen
    for flag in SHOW_FLAGS:
        value = getattr(patch, flag)
        if value is not None:
            changes[flag] = value
    if patch.who_can_follow is not None:
        changes["who_can_follow"] = patch.who_can_follow
    if patch.who_can_friend is not None:
        changes["who_can_friend"] = patch.who_can_friend
    if changes:
        changes["updated_at"] = service._now()
        await db[PROFILES].update_one({"_id": user_id}, {"$set": changes})
        doc = {**doc, **changes}
    return await _my_profile(db, user_id, doc)


# --- the public page ------------------------------------------------------------------------


async def _nothing() -> None:
    """Stands in for a part of the profile the person keeps private."""


async def _recent_trips(db: Database, owner_id: uuid.UUID) -> list[Document]:
    return (
        await db[POSTS]
        .find(
            {
                "author_id": owner_id,
                "type": "activity",
                "visibility": "public",
                "status": "visible",
            }
        )
        .sort([("created_at", -1), ("_id", -1)])
        .limit(RECENT_TRIPS)
        .to_list(None)
    )


async def public_profile(
    db: Database, viewer_id: uuid.UUID, handle: str, locale: str
) -> PublicProfile:
    doc = await db[PROFILES].find_one({"handle": handle.lower()})
    if doc is None:
        raise _not_found()
    owner_id: uuid.UUID = doc["_id"]
    is_self = owner_id == viewer_id
    user, blocks, follow, unlocked, rows, regions, followers = await together(
        db[m.USERS].find_one(
            {"_id": owner_id, "deleted_at": None}, {"display_name": 1, "avatar": 1}
        ),
        db[BLOCKS]
        .find(
            {
                "$or": [
                    {"blocker_id": owner_id, "blocked_id": viewer_id},
                    {"blocker_id": viewer_id, "blocked_id": owner_id},
                ]
            },
            {"blocker_id": 1},
        )
        .to_list(None),
        db[FOLLOWS].find_one({"follower_id": viewer_id, "followee_id": owner_id}, {"_id": 1}),
        _unlocked(db, owner_id, list(doc["showcase"]) if doc["show_showcase"] else []),
        _recent_trips(db, owner_id) if doc["show_recent_trips"] else _nothing(),
        _regions(db, list(doc["region_ids"])) if doc["show_regions"] else _nothing(),
        db[FOLLOWS].count_documents({"followee_id": owner_id})
        if doc["show_followers"]
        else _nothing(),
    )
    blockers = {b["blocker_id"] for b in blocks}
    if user is None or (not is_self and owner_id in blockers):
        raise _not_found()
    blocked = not is_self and viewer_id in blockers

    showcase: list[ShowcaseBadge] | None = None
    if doc["show_showcase"]:
        showcase = [
            ShowcaseBadge(
                id=i,
                group=_DEFINITIONS[i].group,
                tier=_DEFINITIONS[i].tier,
                unlocked_at=unlocked[i]["unlocked_at"],
            )
            for i in doc["showcase"]
            if i in _DEFINITIONS and i in unlocked
        ]
    trips = None
    if rows is not None and not blocked:
        trips = await service._to_posts(db, rows, viewer_id, locale)
    return PublicProfile(
        user=Author(id=owner_id, display_name=user["display_name"], avatar=user.get("avatar")),
        handle=doc["handle"],
        is_self=is_self,
        bio=doc["bio"] if doc["show_bio"] else None,
        regions=regions,
        showcase=showcase,
        recent_trips=trips,
        follower_count=followers,
        following=follow is not None,
        can_follow=not is_self and not blocked and doc["who_can_follow"] == "everyone",
        blocked=blocked,
    )


# --- account data ---------------------------------------------------------------------------


async def export_profile_data(db: Database, user_id: uuid.UUID) -> dict[str, object]:
    doc = await db[PROFILES].find_one({"_id": user_id})
    return {
        "profile": None
        if doc is None
        else {
            "handle": doc["handle"],
            "bio": doc["bio"],
            "region_ids": [str(i) for i in doc["region_ids"]],
            "showcase": list(doc["showcase"]),
            "who_can_follow": doc["who_can_follow"],
            "who_can_friend": doc.get("who_can_friend", "everyone"),
            **{flag: doc[flag] for flag in SHOW_FLAGS},
        },
    }


async def delete_profile_data(db: Database, user_id: uuid.UUID) -> None:
    await db[PROFILES].delete_one({"_id": user_id})
    await db[BLOCKS].delete_many({"$or": [{"blocker_id": user_id}, {"blocked_id": user_id}]})
