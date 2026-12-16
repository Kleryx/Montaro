"""Community: posts, comments, reactions, follows and saves.

Who sees what: a post is `public` (everybody who is signed in), `followers` (its author and the
people who follow the author) or `group` (the members of one group tour). The author always sees
their own posts, also when a moderator hid them; nobody else sees a hidden post, or its comments.

Privacy of activity posts: the author picks what to show (map, statistics, photos) and everything
is off until chosen. A post never stores the exact track, the start point or the time of day. The
route is the track without the points in the author's privacy zones, rounded to about one
kilometre, reduced to at most `ROUTE_POINTS` points, and shown only `ROUTE_DELAY_HOURS` after the
post was created; before that the answer says `route: null` and when it becomes visible. Nothing
here uses a person's position: `nearby` is a county the caller names.
"""

import uuid
from datetime import datetime, timedelta

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.background import in_background, together
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.community import notifications as community_notifications
from montaro_api.modules.community import follow_policy, safety
from montaro_api.modules.community.schema import (
    ACTIVITY_TYPES,
    COMMENTS,
    FOLLOWS,
    POSTS,
    REACTION_KINDS,
    REACTIONS,
    ROUTE_DELAY_HOURS,
    SAVES,
)
from montaro_api.modules.community.schemas import (
    ActivityStats,
    Author,
    Comment,
    CommentCreate,
    CommentPage,
    FollowedPage,
    FollowedUser,
    FollowOut,
    GridPage,
    PlaceRef,
    Post,
    PostCreate,
    PostPage,
    PostPatch,
    PostPhotoIn,
    ReactionOut,
    RefOut,
    SaveOut,
    ShareOut,
)
from montaro_api.modules.community import post_photos
from montaro_api.modules.groups.schema import GROUP_MEMBERS
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.photos.service import _urls as photo_urls
from montaro_api.modules.privacy.service import apply_privacy_zones
from montaro_api.modules.trails.service import display_name as trail_name

ROUTE_POINTS = 40
HUT_CATEGORIES = ("alpine_hut", "wilderness_hut")
FOR_YOU_SAMPLE = 50
# What the name and the link of a trail need; the document also holds the whole track.
TRAIL_NAME_FIELDS = {"name": 1, "from_name": 1, "to_name": 1, "slug": 1}


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found(what: str = "Post") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )


def _counts(doc: Document) -> dict[str, int]:
    stored = doc.get("reaction_counts", {})
    return {kind: int(stored.get(kind, 0)) for kind in REACTION_KINDS}


def _blank_counts() -> dict[str, int]:
    return dict.fromkeys(REACTION_KINDS, 0)


def _after(cursor: Cursor, field: str = "created_at", direction: int = -1) -> Document:
    try:
        stamp = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    op = "$lt" if direction < 0 else "$gt"
    return {"$or": [{field: {op: stamp}}, {field: stamp, "_id": {op: last_id}}]}


# --- who sees what -------------------------------------------------------------------------


async def _followed_ids(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(await db[FOLLOWS].distinct("followee_id", {"follower_id": user_id}))


async def _group_ids(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(await db[GROUP_MEMBERS].distinct("group_id", {"user_id": user_id}))


async def visible_to(db: Database, viewer_id: uuid.UUID) -> Document:
    """The query selecting the posts the viewer may see."""
    # Blocking works both ways: neither person sees the other's posts (#1341).
    followed, groups, blocked = await together(
        _followed_ids(db, viewer_id),
        _group_ids(db, viewer_id),
        safety.blocked_between(db, viewer_id),
    )
    allowed: Document = {
        "$or": [
            {"author_id": viewer_id},
            {"status": "visible", "visibility": "public"},
            {"status": "visible", "visibility": "followers", "author_id": {"$in": followed}},
            {"status": "visible", "visibility": "group", "group_id": {"$in": groups}},
        ]
    }
    if blocked:
        return {"$and": [{"author_id": {"$nin": blocked}}, allowed]}
    return allowed


async def _load_visible(db: Database, post_id: uuid.UUID, viewer_id: uuid.UUID) -> Document:
    """The post, or 404 when it does not exist or the viewer may not see it (no hint which)."""
    post = await db[POSTS].find_one({"$and": [{"_id": post_id}, await visible_to(db, viewer_id)]})
    if post is None:
        raise _not_found()
    return post


async def _load_own(db: Database, post_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    post = await db[POSTS].find_one({"_id": post_id, "author_id": user_id})
    if post is None:
        raise _not_found()
    return post


async def _require_member(db: Database, user_id: uuid.UUID, group_id: uuid.UUID) -> None:
    member = await db[GROUP_MEMBERS].find_one({"group_id": group_id, "user_id": user_id})
    if member is None:
        raise AppError("not_a_member", 403, "You are not a member of this group.")


# --- creating a post ------------------------------------------------------------------------


async def _county_of_trail(db: Database, trail_id: uuid.UUID) -> uuid.UUID | None:
    area_ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": trail_id})
    if not area_ids:
        return None
    county = await db[m.AREAS].find_one(
        {"_id": {"$in": area_ids}, "kind": "county", "status": "active"}, {"_id": 1}
    )
    return county["_id"] if county else None


def generalize_route(coordinates: list[list[float]]) -> list[list[float]]:
    """Two decimals (about 1 km), no repeated points, at most `ROUTE_POINTS` points."""
    rounded: list[list[float]] = []
    for point in coordinates:
        spot = [round(point[0], 2), round(point[1], 2)]
        if not rounded or rounded[-1] != spot:
            rounded.append(spot)
    if len(rounded) <= ROUTE_POINTS:
        return rounded
    step = (len(rounded) - 1) / (ROUTE_POINTS - 1)
    return [rounded[round(i * step)] for i in range(ROUTE_POINTS)]


async def _own_photo_ids(db: Database, user_id: uuid.UUID, ids: list[uuid.UUID]) -> list[uuid.UUID]:
    found = await db[PHOTOS].distinct(
        "_id", {"_id": {"$in": ids}, "author_id": user_id, "status": "visible"}
    )
    if len(set(found)) != len(set(ids)):
        raise _invalid("share.photo_ids", "not_found")
    return list(dict.fromkeys(ids))


async def _activity_part(
    db: Database, user_id: uuid.UUID, payload: PostCreate, now: datetime
) -> Document:
    assert payload.ref is not None  # noqa: S101 - checked by PostCreate
    activity = await db[ACTIVITIES].find_one({"_id": payload.ref.id, "user_id": user_id})
    if activity is None:
        raise _invalid("ref.id", "not_found")
    if activity.get("source") == "strava" or activity.get("exclude_from_aggregates"):
        raise AppError(
            "not_shareable", 422, "Activities imported from Strava cannot be shared here."
        )
    share = payload.share
    show_map = bool(share and share.show_map)
    show_stats = bool(share and share.show_stats)
    show_photos = bool(share and share.show_photos)
    route = None
    if show_map:
        shown = await apply_privacy_zones(db, user_id, activity["geometry"]["coordinates"])
        route = generalize_route(shown)
    stored_share = {
        "show_map": show_map,
        "show_stats": show_stats,
        "show_photos": show_photos,
        "route": route,
        "route_visible_at": now + timedelta(hours=ROUTE_DELAY_HOURS) if show_map else None,
        "stats": (
            {
                "distance_m": activity["distance_m"],
                "ascent_m": activity.get("ascent_m"),
                "moving_time_s": activity["moving_time_s"],
            }
            if show_stats
            else None
        ),
        "photo_ids": (
            await _own_photo_ids(db, user_id, share.photo_ids) if share and show_photos else []
        ),
        "day": activity["started_at"].date().isoformat(),
    }
    activity_type = activity["type"] if activity["type"] in ACTIVITY_TYPES else None
    county = await _county_of_trail(db, activity["trail_id"]) if activity.get("trail_id") else None
    return {"share": stored_share, "activity_type": activity_type, "county_id": county}


async def _reference_part(db: Database, user_id: uuid.UUID, payload: PostCreate) -> Document:
    ref = payload.ref
    if ref is None:
        return {}
    if ref.kind == "trail":
        trail = await db[m.TRAILS].find_one({"_id": ref.id, "status": "active"})
        if trail is None:
            raise _invalid("ref.id", "not_found")
        return {
            "county_id": await _county_of_trail(db, ref.id),
            "activity_type": trail["activity"] if trail["activity"] in ACTIVITY_TYPES else None,
        }
    if ref.kind in ("peak", "hut"):
        categories = ["peak"] if ref.kind == "peak" else list(HUT_CATEGORIES)
        found = await db[m.POIS].find_one(
            {"_id": ref.id, "category": {"$in": categories}, "status": "active"}, {"_id": 1}
        )
        if found is None:
            raise _invalid("ref.id", "not_found")
        return {}
    if ref.kind == "photo":
        photo = await db[PHOTOS].find_one(
            {"_id": ref.id, "author_id": user_id, "status": "visible"}, {"_id": 1}
        )
        if photo is None:
            raise _invalid("ref.id", "not_found")
    return {}


async def create_post(
    db: Database, user_id: uuid.UUID, payload: PostCreate, locale: str
) -> Post:
    await safety.check_new_post(db, user_id, payload.text)
    if payload.visibility == "group":
        assert payload.group_id is not None  # noqa: S101 - checked by PostCreate
        await _require_member(db, user_id, payload.group_id)
    now = _now()
    extra = (
        await _activity_part(db, user_id, payload, now)
        if payload.type == "activity"
        else await _reference_part(db, user_id, payload)
    )
    post_id = uuid.uuid4()
    # The photos are processed first: if one fails, no post is made and the error is shown.
    photo_ids = await post_photos.attach(db, user_id, post_id, payload.photos)
    doc: Document = {
        "_id": post_id,
        "author_id": user_id,
        "type": payload.type,
        "text": payload.text,
        "ref": payload.ref.model_dump() if payload.ref else None,
        "visibility": payload.visibility,
        "group_id": payload.group_id,
        "county_id": None,
        "activity_type": None,
        "share": None,
        "photo_ids": photo_ids,
        "status": "visible",
        "reaction_counts": _blank_counts(),
        "comment_count": 0,
        "created_at": now,
        "updated_at": now,
        **extra,
    }
    try:
        await db[POSTS].insert_one(doc)
    except BaseException:
        await post_photos.discard(db, photo_ids)
        raise
    return (await _to_posts(db, [doc], user_id, locale))[0]


async def get_post(db: Database, viewer_id: uuid.UUID, post_id: uuid.UUID, locale: str) -> Post:
    post = await _load_visible(db, post_id, viewer_id)
    return (await _to_posts(db, [post], viewer_id, locale))[0]


async def update_post(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, patch: PostPatch, locale: str
) -> Post:
    post = await _load_own(db, post_id, user_id)
    sent = patch.model_fields_set
    changes: Document = {}
    if "text" in sent and patch.text is not None:
        if post["type"] in ("question", "conditions") and not patch.text:
            raise _invalid("text", "required")
        changes["text"] = patch.text
    if "visibility" in sent and patch.visibility is not None:
        if patch.visibility == "group":
            if patch.group_id is None:
                raise _invalid("group_id", "required")
            await _require_member(db, user_id, patch.group_id)
            changes["group_id"] = patch.group_id
        else:
            if patch.group_id is not None:
                raise _invalid("group_id", "not_allowed")
            changes["group_id"] = None
        changes["visibility"] = patch.visibility
    elif "group_id" in sent:
        raise _invalid("group_id", "needs_visibility")
    if changes:
        await db[POSTS].update_one({"_id": post_id}, {"$set": m.touch(changes)})
        post = await _load_own(db, post_id, user_id)
    return (await _to_posts(db, [post], user_id, locale))[0]


async def delete_post_by_id(db: Database, post_id: uuid.UUID) -> None:
    """Deletes a post with its comments, reactions and saves (used by users and moderators)."""
    await post_photos.delete_for_post(db, post_id)
    comment_ids = await db[COMMENTS].distinct("_id", {"post_id": post_id})
    await db[REACTIONS].delete_many(
        {
            "$or": [
                {"target_type": "post", "target_id": post_id},
                {"target_type": "comment", "target_id": {"$in": comment_ids}},
            ]
        }
    )
    await db[COMMENTS].delete_many({"post_id": post_id})
    await db[SAVES].delete_many({"post_id": post_id})
    await db[POSTS].delete_one({"_id": post_id})


async def delete_post(db: Database, user_id: uuid.UUID, post_id: uuid.UUID) -> None:
    await _load_own(db, post_id, user_id)
    await delete_post_by_id(db, post_id)


async def add_photo(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, item: PostPhotoIn, locale: str
) -> Post:
    post = await _load_own(db, post_id, user_id)
    await post_photos.add(db, user_id, post, item)
    return await get_post(db, user_id, post_id, locale)


async def remove_photo(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, photo_id: uuid.UUID, locale: str
) -> Post:
    post = await _load_own(db, post_id, user_id)
    await post_photos.remove(db, post, photo_id)
    return await get_post(db, user_id, post_id, locale)


async def reorder_photos(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, order: list[uuid.UUID], locale: str
) -> Post:
    post = await _load_own(db, post_id, user_id)
    await post_photos.reorder(db, post, order)
    return await get_post(db, user_id, post_id, locale)


async def photo_grid(
    db: Database,
    page: PageParams,
    locale: str,
    user_id: uuid.UUID | None,
    place: PlaceRef | None,
) -> GridPage:
    return await post_photos.grid(db, page, locale, user_id=user_id, place=place)


# --- answers --------------------------------------------------------------------------------


async def _authors(db: Database, ids: set[uuid.UUID]) -> dict[uuid.UUID, Author]:
    return {
        u["_id"]: Author(id=u["_id"], display_name=u["display_name"], avatar=u.get("avatar"))
        async for u in db[m.USERS].find(
            {"_id": {"$in": list(ids)}}, {"display_name": 1, "avatar": 1}
        )
    }


def _author(authors: dict[uuid.UUID, Author], user_id: uuid.UUID) -> Author:
    return authors.get(user_id) or Author(id=user_id, display_name="")


async def _my_reactions(
    db: Database, viewer_id: uuid.UUID, target_type: str, ids: list[uuid.UUID]
) -> dict[uuid.UUID, str]:
    return {
        r["target_id"]: r["kind"]
        async for r in db[REACTIONS].find(
            {"user_id": viewer_id, "target_type": target_type, "target_id": {"$in": ids}}
        )
    }


async def _refs_out(
    db: Database, docs: list[Document], locale: str
) -> dict[uuid.UUID, RefOut | None]:
    """What each post is about, by post id; one query per kind, whatever the number of posts."""
    wanted: dict[str, set[uuid.UUID]] = {
        "trail": set(), "poi": set(), "activity": set(), "photo": set()
    }  # fmt: skip
    for doc in docs:
        if ref := doc.get("ref"):
            wanted["poi" if ref["kind"] in ("peak", "hut") else ref["kind"]].add(ref["id"])

    async def read(
        kind: str, collection: str, fields: Document, extra: Document
    ) -> dict[uuid.UUID, Document]:
        if not wanted[kind]:
            return {}
        query = {"_id": {"$in": list(wanted[kind])}, **extra}
        return {d["_id"]: d async for d in db[collection].find(query, fields)}

    trails, pois, activities, visible_photos = await together(
        read("trail", m.TRAILS, TRAIL_NAME_FIELDS, {}),
        read("poi", m.POIS, {"name": 1, "tags": 1}, {}),
        read("activity", ACTIVITIES, {"name": 1}, {}),
        read("photo", PHOTOS, {"_id": 1}, {"status": "visible"}),
    )
    out: dict[uuid.UUID, RefOut | None] = {}
    for doc in docs:
        ref = doc.get("ref")
        if not ref:
            out[doc["_id"]] = None
            continue
        kind, ref_id = ref["kind"], ref["id"]
        name: str | None = None
        slug: str | None = None
        thumb: str | None = None
        if kind == "trail":
            if trail := trails.get(ref_id):
                name, slug = trail_name(trail, locale), trail.get("slug")
        elif kind in ("peak", "hut"):
            if poi := pois.get(ref_id):
                name = poi.get("name") or (poi.get("tags") or {}).get("name")
        elif kind == "activity":
            name = activities[ref_id]["name"] if ref_id in activities else None
        elif kind == "photo":
            thumb = photo_urls(ref_id).thumb_400 if ref_id in visible_photos else None
        out[doc["_id"]] = RefOut(kind=kind, id=ref_id, name=name, slug=slug, thumb_url=thumb)
    return out


def _share_out(post: Document, now: datetime) -> ShareOut | None:
    share = post.get("share")
    if not share:
        return None
    visible_at = share.get("route_visible_at")
    route = share.get("route") if visible_at is not None and visible_at <= now else None
    stats = share.get("stats")
    return ShareOut(
        show_map=share["show_map"],
        show_stats=share["show_stats"],
        show_photos=share["show_photos"],
        day=share.get("day"),
        stats=ActivityStats(**stats) if stats else None,
        route=route,
        route_visible_at=visible_at,
        photo_urls=[photo_urls(i).medium_1024 for i in share.get("photo_ids", [])],
    )


async def _to_posts(
    db: Database, docs: list[Document], viewer_id: uuid.UUID, locale: str
) -> list[Post]:
    ids = [d["_id"] for d in docs]
    if not docs:
        return []
    authors, mine, saved, photos, refs = await together(
        _authors(db, {d["author_id"] for d in docs}),
        _my_reactions(db, viewer_id, "post", ids),
        db[SAVES].distinct("post_id", {"user_id": viewer_id, "post_id": {"$in": ids}}),
        post_photos.photos_of_posts(db, docs, viewer_id, locale),
        _refs_out(db, docs, locale),
    )
    now = _now()
    return [
        Post(
            id=d["_id"],
            type=d["type"],
            author=_author(authors, d["author_id"]),
            text=d["text"],
            ref=refs[d["_id"]],
            visibility=d["visibility"],
            group_id=d.get("group_id"),
            county_id=d.get("county_id"),
            activity_type=d.get("activity_type"),
            share=_share_out(d, now),
            photos=photos.get(d["_id"], []),
            status=d["status"],
            reaction_counts=_counts(d),
            my_reaction=mine.get(d["_id"]),  # type: ignore[arg-type]
            comment_count=d["comment_count"],
            saved=d["_id"] in saved,
            created_at=d["created_at"],
            updated_at=d["updated_at"],
        )
        for d in docs
    ]


# --- feeds ----------------------------------------------------------------------------------


async def _page(
    db: Database,
    query: Document,
    page: PageParams,
    viewer_id: uuid.UUID,
    locale: str,
    *,
    personalized: bool | None = None,
) -> PostPage:
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows = [
        r
        async for r in db[POSTS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return PostPage(
        items=await _to_posts(db, rows, viewer_id, locale),
        next_cursor=next_cursor,
        personalized=personalized,
    )


async def _interests(db: Database, user_id: uuid.UUID) -> tuple[list[str], list[uuid.UUID]]:
    """The activity types and the counties of the person's own recent activities and posts."""
    types: set[str] = set()
    trail_ids: set[uuid.UUID] = set()
    activities, posts = await together(
        db[ACTIVITIES]
        .find({"user_id": user_id}, {"type": 1, "trail_id": 1})
        .sort([("started_at", -1), ("_id", -1)])
        .limit(FOR_YOU_SAMPLE)
        .to_list(None),
        db[POSTS]
        .find({"author_id": user_id}, {"county_id": 1, "activity_type": 1})
        .limit(FOR_YOU_SAMPLE)
        .to_list(None),
    )
    for a in activities:
        if a["type"] in ACTIVITY_TYPES:
            types.add(a["type"])
        if a.get("trail_id"):
            trail_ids.add(a["trail_id"])
    counties: set[uuid.UUID] = set()
    if trail_ids:
        area_ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": {"$in": list(trail_ids)}})
        counties.update(await db[m.AREAS].distinct("_id", {"_id": {"$in": area_ids}, "kind": "county"}))
    for p in posts:
        if p.get("activity_type"):
            types.add(p["activity_type"])
        if p.get("county_id"):
            counties.add(p["county_id"])
    return sorted(types), list(counties)


async def feed(
    db: Database,
    viewer_id: uuid.UUID,
    scope: str,
    county_id: uuid.UUID | None,
    page: PageParams,
    locale: str,
) -> PostPage:
    if scope == "following":
        visible, followed = await together(visible_to(db, viewer_id), _followed_ids(db, viewer_id))
        query = {"$and": [visible, {"author_id": {"$in": followed}}]}
        return await _page(db, query, page, viewer_id, locale)
    if scope == "nearby":
        if county_id is None:
            raise _invalid("county_id", "required")
        visible, county = await together(
            visible_to(db, viewer_id),
            db[m.AREAS].find_one({"_id": county_id, "kind": "county"}, {"_id": 1}),
        )
        if county is None:
            raise _invalid("county_id", "not_found")
        return await _page(
            db, {"$and": [visible, {"county_id": county_id}]}, page, viewer_id, locale
        )
    visible, (types, counties) = await together(
        visible_to(db, viewer_id), _interests(db, viewer_id)
    )
    if not types and not counties:
        # Nothing known about the person: the newest public posts, and the answer says so.
        query = {"$and": [visible, {"visibility": "public", "author_id": {"$ne": viewer_id}}]}
        return await _page(db, query, page, viewer_id, locale, personalized=False)
    match = {
        "$or": [{"county_id": {"$in": counties}}, {"activity_type": {"$in": types}}],
        "author_id": {"$ne": viewer_id},
    }
    return await _page(db, {"$and": [visible, match]}, page, viewer_id, locale, personalized=True)


async def user_posts(
    db: Database, viewer_id: uuid.UUID, author_id: uuid.UUID, page: PageParams, locale: str
) -> PostPage:
    visible = await visible_to(db, viewer_id)
    return await _page(db, {"$and": [visible, {"author_id": author_id}]}, page, viewer_id, locale)


async def saved_posts(
    db: Database, viewer_id: uuid.UUID, page: PageParams, locale: str
) -> PostPage:
    """The posts the person saved and may still see, most recently saved first."""
    query: Document = {"user_id": viewer_id}
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows: list[Document] = []
    has_more = False
    visible = await visible_to(db, viewer_id)
    # A saved post can have become invisible: read on until the page is full.
    async with db[SAVES].find(query).sort([("created_at", -1), ("_id", -1)]) as cursor:
        while not has_more and (saves := await cursor.to_list(page.limit + 1)):
            ids = [s["post_id"] for s in saves]
            posts = {
                p["_id"]: p
                async for p in db[POSTS].find({"$and": [{"_id": {"$in": ids}}, visible]})
            }
            for save in saves:
                post = posts.get(save["post_id"])
                if post is None:
                    continue
                if len(rows) == page.limit:
                    has_more = True
                    break
                rows.append({**post, "_saved_at": save["created_at"], "_save_id": save["_id"]})
    next_cursor = (
        encode_cursor(rows[-1]["_saved_at"].isoformat(), rows[-1]["_save_id"]) if has_more else None
    )
    return PostPage(items=await _to_posts(db, rows, viewer_id, locale), next_cursor=next_cursor)


# --- comments -------------------------------------------------------------------------------


async def add_comment(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, payload: CommentCreate
) -> Comment:

    async def target() -> Document:
        found = await _load_visible(db, post_id, user_id)
        if found["status"] != "visible":
            raise _not_found()
        return found

    post, _ = await together(target(), safety.check_new_comment(db, user_id, payload.text))
    parent_author: uuid.UUID | None = None
    if payload.parent_id is not None:
        parent = await db[COMMENTS].find_one({"_id": payload.parent_id, "post_id": post_id})
        if parent is None or parent["status"] != "visible":
            raise _invalid("parent_id", "not_found")
        if await safety.is_blocked_between(db, user_id, parent["author_id"]):
            raise _invalid("parent_id", "not_found")
        parent_author = parent["author_id"]
        if parent.get("parent_id") is not None:
            raise _invalid("parent_id", "replies_have_one_level")
    doc: Document = {
        "_id": uuid.uuid4(),
        "post_id": post_id,
        "parent_id": payload.parent_id,
        "author_id": user_id,
        "text": payload.text,
        "status": "visible",
        "reaction_counts": _blank_counts(),
        "created_at": _now(),
    }
    await db[COMMENTS].insert_one(doc)
    await community_notifications.notify_comment(db, user_id, post, parent_author)
    _, comments = await together(
        db[POSTS].update_one({"_id": post_id}, {"$inc": {"comment_count": 1}}),
        _to_comments(db, [doc], user_id),
    )
    return comments[0]  # type: ignore[no-any-return]


async def _to_comments(db: Database, docs: list[Document], viewer_id: uuid.UUID) -> list[Comment]:
    if not docs:
        return []
    authors, mine = await together(
        _authors(db, {d["author_id"] for d in docs}),
        _my_reactions(db, viewer_id, "comment", [d["_id"] for d in docs]),
    )
    return [
        Comment(
            id=d["_id"],
            post_id=d["post_id"],
            parent_id=d.get("parent_id"),
            author=_author(authors, d["author_id"]),
            text=d["text"],
            status=d["status"],
            reaction_counts=_counts(d),
            my_reaction=mine.get(d["_id"]),  # type: ignore[arg-type]
            created_at=d["created_at"],
        )
        for d in docs
    ]


async def list_comments(
    db: Database, viewer_id: uuid.UUID, post_id: uuid.UUID, page: PageParams
) -> CommentPage:
    """Comments oldest first; a reply follows the comment it answers is up to the client
    (`parent_id`). A hidden comment is listed only to its author."""
    _, blocked = await together(
        _load_visible(db, post_id, viewer_id), safety.blocked_between(db, viewer_id)
    )
    query: Document = {
        "post_id": post_id,
        "$or": [{"status": "visible"}, {"author_id": viewer_id}],
    }
    if blocked:
        query["author_id"] = {"$nin": blocked}
    if page.cursor:
        query = {"$and": [query, _after(page.cursor, direction=1)]}
    rows = [
        r
        async for r in db[COMMENTS]
        .find(query)
        .sort([("created_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return CommentPage(items=await _to_comments(db, rows, viewer_id), next_cursor=next_cursor)


async def delete_comment_by_id(db: Database, comment_id: uuid.UUID) -> None:
    """Deletes a comment and its replies, with their reactions; the post counter goes down."""
    ids = [comment_id, *await db[COMMENTS].distinct("_id", {"parent_id": comment_id})]
    comment = await db[COMMENTS].find_one({"_id": comment_id}, {"post_id": 1})
    await db[REACTIONS].delete_many({"target_type": "comment", "target_id": {"$in": ids}})
    removed = await db[COMMENTS].delete_many({"_id": {"$in": ids}})
    if comment and removed.deleted_count:
        await db[POSTS].update_one(
            {"_id": comment["post_id"]}, {"$inc": {"comment_count": -removed.deleted_count}}
        )


async def delete_comment(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, comment_id: uuid.UUID
) -> None:
    """The author of the comment, or the author of the post, can delete it."""
    post, comment = await together(
        db[POSTS].find_one({"_id": post_id}, {"author_id": 1}),
        db[COMMENTS].find_one({"_id": comment_id, "post_id": post_id}, {"author_id": 1}),
    )
    if post is None or comment is None:
        raise _not_found("Comment")
    if user_id not in (comment["author_id"], post["author_id"]):
        raise AppError("forbidden", 403, "You cannot delete this comment.")
    await delete_comment_by_id(db, comment_id)


# --- reactions ------------------------------------------------------------------------------


async def _target(
    db: Database, viewer_id: uuid.UUID, target_type: str, target_id: uuid.UUID
) -> str:
    """The collection of the target, after checking the viewer may see it."""
    if target_type == "post":
        await _load_visible(db, target_id, viewer_id)
        return POSTS
    comment = await db[COMMENTS].find_one({"_id": target_id})
    if comment is None or (comment["status"] != "visible" and comment["author_id"] != viewer_id):
        raise _not_found("Comment")
    blocked, _ = await together(
        safety.is_blocked_between(db, viewer_id, comment["author_id"]),
        _load_visible(db, comment["post_id"], viewer_id),
    )
    if blocked:
        raise _not_found("Comment")
    return COMMENTS


async def _add_to_counts(
    db: Database,
    collection: str,
    target_id: uuid.UUID,
    changes: dict[str, int],
    match: Document | None = None,
) -> Document | None:
    """Changes the counters of a post or comment and returns them, in one round trip."""
    return await db[collection].find_one_and_update(
        {"_id": target_id, **(match or {})},
        {"$inc": {f"reaction_counts.{kind}": by for kind, by in changes.items()}},
        projection={"reaction_counts": 1},
        return_document=ReturnDocument.AFTER,
    )


async def react(
    db: Database, user_id: uuid.UUID, target_type: str, target_id: uuid.UUID, kind: str
) -> ReactionOut:
    """One reaction per person and item: a new kind replaces the old one."""
    key = {"target_type": target_type, "target_id": target_id, "user_id": user_id}
    _, collection, existing = await together(
        safety.require_not_suspended(db, user_id),
        _target(db, user_id, target_type, target_id),
        db[REACTIONS].find_one(key),
    )
    added = False
    doc: Document | None = None
    for attempt in range(2):
        if attempt:
            existing = await db[REACTIONS].find_one(key)
        if existing is not None:
            if existing["kind"] != kind:
                await db[REACTIONS].update_one({"_id": existing["_id"]}, {"$set": {"kind": kind}})
                doc = await _add_to_counts(
                    db, collection, target_id, {existing["kind"]: -1, kind: 1}
                )
            break
        try:
            await db[REACTIONS].insert_one(
                {"_id": uuid.uuid4(), **key, "kind": kind, "created_at": _now()}
            )
        except DuplicateKeyError:
            continue  # two requests at once: the second one replaces
        doc = await _add_to_counts(db, collection, target_id, {kind: 1})
        added = True
        break
    if added:  # a new reaction only: changing the kind does not notify again
        await _notify_reaction(db, user_id, target_type, target_id)
    if doc is None:
        doc = await db[collection].find_one({"_id": target_id}, {"reaction_counts": 1})
    return ReactionOut(kind=kind, reaction_counts=_counts(doc or {}))  # type: ignore[arg-type]


@in_background
async def _notify_reaction(
    db: Database, actor_id: uuid.UUID, target_type: str, target_id: uuid.UUID
) -> None:
    target = await db[POSTS if target_type == "post" else COMMENTS].find_one({"_id": target_id})
    if target is None:
        return
    post = target
    if target_type == "comment":
        post = await db[POSTS].find_one({"_id": target["post_id"]}) or {}
        if not post:
            return
    await community_notifications.notify_reaction(
        db, actor_id, post, target_type, target["author_id"]
    )


async def unreact(
    db: Database, user_id: uuid.UUID, target_type: str, target_id: uuid.UUID
) -> ReactionOut:
    collection = await _target(db, user_id, target_type, target_id)
    key = {"target_type": target_type, "target_id": target_id, "user_id": user_id}
    existing = await db[REACTIONS].find_one_and_delete(key)
    doc: Document | None = None
    if existing is not None:
        was = existing["kind"]
        doc = await _add_to_counts(
            db, collection, target_id, {was: -1}, {f"reaction_counts.{was}": {"$gt": 0}}
        )
    if doc is None:
        doc = await db[collection].find_one({"_id": target_id}, {"reaction_counts": 1})
    return ReactionOut(kind=None, reaction_counts=_counts(doc or {}))


# --- follows and saves ----------------------------------------------------------------------


async def follow(db: Database, user_id: uuid.UUID, followee_id: uuid.UUID) -> FollowOut:
    if followee_id == user_id:
        raise AppError("cannot_follow_self", 422, "You cannot follow yourself.")

    async def reachable() -> None:
        target, blocked = await together(
            db[m.USERS].find_one({"_id": followee_id, "deleted_at": None}, {"_id": 1}),
            safety.is_blocked_between(db, user_id, followee_id),
        )
        if target is None or blocked:
            raise _not_found("User")

    # In this order: somebody blocked learns "not found", never the choice of the person.
    await together(
        safety.require_not_suspended(db, user_id),
        reachable(),
        follow_policy.ensure_may_follow(db, followee_id),
    )
    try:
        await db[FOLLOWS].insert_one(
            {
                "_id": uuid.uuid4(),
                "follower_id": user_id,
                "followee_id": followee_id,
                "created_at": _now(),
            }
        )
    except DuplicateKeyError:
        return FollowOut(user_id=followee_id, following=True)  # repeated: no second notification
    await community_notifications.notify_follow(db, user_id, followee_id)
    return FollowOut(user_id=followee_id, following=True)


async def unfollow(db: Database, user_id: uuid.UUID, followee_id: uuid.UUID) -> FollowOut:
    await db[FOLLOWS].delete_one({"follower_id": user_id, "followee_id": followee_id})
    return FollowOut(user_id=followee_id, following=False)


async def list_following(db: Database, user_id: uuid.UUID, page: PageParams) -> FollowedPage:
    query: Document = {"follower_id": user_id}
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows = [
        r
        async for r in db[FOLLOWS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    authors = await _authors(db, {r["followee_id"] for r in rows})
    next_cursor = encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    return FollowedPage(
        items=[
            FollowedUser(user=_author(authors, r["followee_id"]), since=r["created_at"])
            for r in rows
        ],
        next_cursor=next_cursor,
    )


async def save(db: Database, user_id: uuid.UUID, post_id: uuid.UUID) -> SaveOut:
    await _load_visible(db, post_id, user_id)
    try:
        await db[SAVES].insert_one(
            {"_id": uuid.uuid4(), "user_id": user_id, "post_id": post_id, "created_at": _now()}
        )
    except DuplicateKeyError:
        pass
    return SaveOut(post_id=post_id, saved=True)


async def unsave(db: Database, user_id: uuid.UUID, post_id: uuid.UUID) -> SaveOut:
    await db[SAVES].delete_one({"user_id": user_id, "post_id": post_id})
    return SaveOut(post_id=post_id, saved=False)
