"""Personal data export: the user's posts, comments, reactions, saves and who they follow.

An activity post is exported as it is stored (generalized route, no exact track); the other
people's posts appear only as ids, never with their text."""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.community import clubs, friends, messages, partners, profiles, safety, thanks
from montaro_api.modules.community.schema import COMMENTS, FOLLOWS, POSTS, REACTIONS, SAVES
from montaro_api.modules.photos.schema import PHOTOS


def _iso(value: datetime) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


def _id(value: uuid.UUID | None) -> str | None:
    return str(value) if value is not None else None


def _share(share: dict[str, Any] | None) -> dict[str, Any] | None:
    if not share:
        return None
    visible_at = share.get("route_visible_at")
    return {
        "show_map": share["show_map"],
        "show_stats": share["show_stats"],
        "show_photos": share["show_photos"],
        "day": share.get("day"),
        "stats": share.get("stats"),
        "route": share.get("route"),
        "route_visible_at": _iso(visible_at) if visible_at else None,
        "photo_ids": [str(i) for i in share.get("photo_ids", [])],
    }


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    posts = await db[POSTS].find({"author_id": user_id}).sort([("created_at", 1), ("_id", 1)]).to_list(None)
    comments = (
        await db[COMMENTS].find({"author_id": user_id}).sort([("created_at", 1), ("_id", 1)]).to_list(None)
    )
    reactions = (
        await db[REACTIONS].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)]).to_list(None)
    )
    saves = await db[SAVES].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)]).to_list(None)
    follows = (
        await db[FOLLOWS].find({"follower_id": user_id}).sort([("created_at", 1), ("_id", 1)]).to_list(None)
    )
    photos = {
        p["_id"]: p
        async for p in db[PHOTOS].find({"author_id": user_id, "post_id": {"$type": "binData"}})
    }
    followers = await db[FOLLOWS].count_documents({"followee_id": user_id})
    names = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find(
            {"_id": {"$in": [f["followee_id"] for f in follows]}}, {"display_name": 1}
        )
    }
    return {
        "posts": [
            {
                "id": str(p["_id"]),
                "type": p["type"],
                "text": p["text"],
                "ref": {"kind": p["ref"]["kind"], "id": str(p["ref"]["id"])} if p.get("ref") else None,
                "visibility": p["visibility"],
                "group_id": _id(p.get("group_id")),
                "county_id": _id(p.get("county_id")),
                "activity_type": p.get("activity_type"),
                "share": _share(p.get("share")),
                # The photos of the post, in order. Only what the author wrote and chose: never
                # coordinates (none are kept). The file of each is `photos/<id>/large_2048.webp`.
                "photos": [
                    {
                        "id": str(i),
                        "status": photos[i]["status"],
                        "caption": photos[i]["caption"],
                        "alt_text": photos[i]["alt_text"],
                        "place": (
                            {"kind": photos[i]["place"]["kind"], "id": str(photos[i]["place"]["id"])}
                            if photos[i].get("place")
                            else None
                        ),
                        "created_at": _iso(photos[i]["created_at"]),
                    }
                    for i in p.get("photo_ids", [])
                    if i in photos
                ],
                "status": p["status"],
                "reaction_counts": p["reaction_counts"],
                "comment_count": p["comment_count"],
                "created_at": _iso(p["created_at"]),
                "updated_at": _iso(p["updated_at"]),
            }
            for p in posts
        ],
        "comments": [
            {
                "id": str(c["_id"]),
                "post_id": str(c["post_id"]),
                "parent_id": _id(c.get("parent_id")),
                "text": c["text"],
                "status": c["status"],
                "created_at": _iso(c["created_at"]),
            }
            for c in comments
        ],
        "reactions": [
            {
                "target_type": r["target_type"],
                "target_id": str(r["target_id"]),
                "kind": r["kind"],
                "created_at": _iso(r["created_at"]),
            }
            for r in reactions
        ],
        "saves": [{"post_id": str(s["post_id"]), "created_at": _iso(s["created_at"])} for s in saves],
        "following": [
            {
                "user_id": str(f["followee_id"]),
                "display_name": names.get(f["followee_id"], ""),
                "since": _iso(f["created_at"]),
            }
            for f in follows
        ],
        "followers_count": followers,
    } | await safety.export_user_data(db, user_id) | await profiles.export_profile_data(db, user_id) | await messages.export_user_data(db, user_id) | {"clubs": await clubs.export_user_data(db, user_id)} | await partners.export_user_data(db, user_id) | await thanks.export_user_data(db, user_id) | await friends.export_user_data(db, user_id)
