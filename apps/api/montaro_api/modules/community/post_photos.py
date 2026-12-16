"""Photos of community posts (issue #1345).

A post is a carousel of at most `MAX_POST_PHOTOS` photos. They are ordinary documents of the
`photos` module (same bucket, same variants), with `target_type` `post` and `post_id`; the post
keeps their order in `photo_ids`. The file is uploaded with a presigned URL (the upload hangs on
the author until the photo is saved) and is processed right away, when the photo is attached, so
a file that cannot be used stops the post with an error instead of leaving a broken photo.

Privacy: processing re-encodes the pixels only, so EXIF (GPS, date, camera) never reaches the
bucket or the database. The place of a photo is only what the author picks (a trail, peak or
hut); no coordinates are read from the file or stored here. A person sees a photo of someone
else only when it is `visible` (reviewed); the author also sees their own that wait.
"""

import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.background import together
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.community.schema import MAX_POST_PHOTOS, POSTS
from montaro_api.modules.community.schemas import (
    Author,
    GridPage,
    GridPhoto,
    PhotoUploadIn,
    PlaceOut,
    PlaceRef,
    PostPhoto,
    PostPhotoIn,
)
from montaro_api.modules.photos import service as photos
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.photos.schemas import CompleteIn
from montaro_api.modules.trails.service import display_name as trail_name
from montaro_api.modules.trust.service import TrustQuota

HUT_CATEGORIES = ("alpine_hut", "wilderness_hut")
SHOWN = ("visible", "pending_review")


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


def too_many() -> AppError:
    return AppError(
        "too_many_photos", 422, f"A post can have at most {MAX_POST_PHOTOS} photos.",
        {"max": MAX_POST_PHOTOS},
    )  # fmt: skip


async def create_upload(
    db: Database, user_id: uuid.UUID, payload: PhotoUploadIn, quota: TrustQuota
) -> tuple[Document, str]:
    """A presigned upload for a photo that will go in a post (made before the post exists)."""
    await photos.require_verified(db, user_id)
    return await photos.create_upload_for(
        db, user_id, payload.content_type, payload.size_bytes, "user", user_id, quota
    )


async def _check_place(db: Database, place: PlaceRef) -> None:
    if place.kind == "trail":
        found = await db[m.TRAILS].find_one({"_id": place.id, "status": "active"}, {"_id": 1})
    else:
        categories = ["peak"] if place.kind == "peak" else list(HUT_CATEGORIES)
        found = await db[m.POIS].find_one(
            {"_id": place.id, "category": {"$in": categories}, "status": "active"}, {"_id": 1}
        )
    if found is None:
        raise _invalid("photos.place", "not_found")


async def _no_queue(name: str, argument: str) -> None:
    """Posts process their photos at once, so nothing is queued."""


async def discard(db: Database, photo_ids: list[uuid.UUID]) -> None:
    """Removes photos (files and documents) that did not become part of a post."""
    for photo_id in photo_ids:
        photo = await db[PHOTOS].find_one({"_id": photo_id})
        if photo is None:
            continue
        try:
            await photos.delete_photo_objects(photo)
        except AppError:
            pass  # the nightly cleanup deletes what is left in the bucket
        await db[PHOTOS].delete_one({"_id": photo_id})


async def attach(
    db: Database, user_id: uuid.UUID, post_id: uuid.UUID, items: list[PostPhotoIn]
) -> list[uuid.UUID]:
    """Turns the uploads into photos of the post and processes them; returns the photo ids in
    order. If one fails, the ones made so far are removed and the error is raised."""
    for item in items:
        if item.place is not None:
            await _check_place(db, item.place)
    created: list[uuid.UUID] = []
    try:
        for item in items:
            photo = await photos.complete_upload(
                db,
                user_id,
                item.upload_id,
                CompleteIn(caption=item.caption, alt_text=item.alt_text),
                _no_queue,
                attach={
                    "target_type": "post",
                    "target_id": post_id,
                    "post_id": post_id,
                    "place": item.place.model_dump() if item.place else None,
                    "own_content": True,
                },
            )
            created.append(photo["_id"])
            status = await photos.process_photo(db, photo["_id"])
            if status not in SHOWN:
                done = await db[PHOTOS].find_one({"_id": photo["_id"]}, {"rejected_reason": 1})
                reason = (done or {}).get("rejected_reason") or "processing_failed"
                raise AppError(
                    "photo_rejected", 422, "The photo could not be used.",
                    {"upload_id": str(item.upload_id), "reason": reason},
                )  # fmt: skip
    except BaseException:
        await discard(db, created)
        raise
    return created


async def add(
    db: Database, user_id: uuid.UUID, post: Document, item: PostPhotoIn
) -> None:
    if len(post.get("photo_ids", [])) >= MAX_POST_PHOTOS:
        raise too_many()
    (photo_id,) = await attach(db, user_id, post["_id"], [item])
    # The limit is checked again in the same update, so two requests cannot go over it.
    pushed = await db[POSTS].update_one(
        {
            "_id": post["_id"],
            "author_id": user_id,
            f"photo_ids.{MAX_POST_PHOTOS - 1}": {"$exists": False},
        },
        {"$push": {"photo_ids": photo_id}, "$set": m.touch({})},
    )
    if pushed.modified_count == 0:
        await discard(db, [photo_id])
        raise too_many()


async def remove(db: Database, post: Document, photo_id: uuid.UUID) -> None:
    if photo_id not in post.get("photo_ids", []):
        raise AppError("not_found", 404, "Photo not found.")
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    if photo is not None:
        await photos.delete_photo_objects(photo)
        await db[PHOTOS].delete_one({"_id": photo_id})
    await db[POSTS].update_one(
        {"_id": post["_id"]}, {"$pull": {"photo_ids": photo_id}, "$set": m.touch({})}
    )


async def reorder(db: Database, post: Document, order: list[uuid.UUID]) -> None:
    current = post.get("photo_ids", [])
    if len(order) != len(set(order)) or set(order) != set(current):
        raise _invalid("photo_ids", "must_list_every_photo_once")
    await db[POSTS].update_one({"_id": post["_id"]}, {"$set": m.touch({"photo_ids": order})})


async def delete_for_post(db: Database, post_id: uuid.UUID) -> None:
    """Deletes the photos of a post: the files first, so a storage error can be retried."""
    async for photo in db[PHOTOS].find({"post_id": post_id}):
        await photos.delete_photo_objects(photo)
    await db[PHOTOS].delete_many({"post_id": post_id})


# --- reading ---------------------------------------------------------------------------------


async def _place_names(
    db: Database, docs: list[Document], locale: str
) -> dict[tuple[str, uuid.UUID], str | None]:
    wanted = {(d["place"]["kind"], d["place"]["id"]) for d in docs if d.get("place")}
    names: dict[tuple[str, uuid.UUID], str | None] = {key: None for key in wanted}
    trails = [i for k, i in wanted if k == "trail"]
    pois = [i for k, i in wanted if k != "trail"]
    if not wanted:
        return names
    trail_docs, poi_docs = await together(
        # Only the fields of the name: the whole track of a trail is large.
        db[m.TRAILS]
        .find({"_id": {"$in": trails}}, {"name": 1, "from_name": 1, "to_name": 1})
        .to_list(None),
        db[m.POIS].find({"_id": {"$in": pois}}, {"name": 1, "tags": 1, "category": 1}).to_list(None),
    )
    for trail in trail_docs:
        names[("trail", trail["_id"])] = trail_name(trail, locale)
    for poi in poi_docs:
        kind = "peak" if poi.get("category") == "peak" else "hut"
        names[(kind, poi["_id"])] = poi.get("name") or (poi.get("tags") or {}).get("name")
    return names


def _place(doc: Document, names: dict[tuple[str, uuid.UUID], str | None]) -> PlaceOut | None:
    place = doc.get("place")
    if not place:
        return None
    return PlaceOut(kind=place["kind"], id=place["id"], name=names.get((place["kind"], place["id"])))


async def photos_of_posts(
    db: Database, posts: list[Document], viewer_id: uuid.UUID, locale: str
) -> dict[uuid.UUID, list[PostPhoto]]:
    """The photos of each post, in the author's order. Others see only `visible` photos."""
    ids = [i for p in posts for i in p.get("photo_ids", [])]
    if not ids:
        return {}
    docs = {d["_id"]: d async for d in db[PHOTOS].find({"_id": {"$in": ids}})}
    names = await _place_names(db, list(docs.values()), locale)
    out: dict[uuid.UUID, list[PostPhoto]] = {}
    for post in posts:
        own = post["author_id"] == viewer_id
        shown: list[PostPhoto] = []
        for photo_id in post.get("photo_ids", []):
            doc = docs.get(photo_id)
            if doc is None or not (own or doc["status"] == "visible"):
                continue
            shown.append(
                PostPhoto(
                    id=photo_id,
                    status=doc["status"],
                    urls=photos._urls(photo_id) if doc["status"] in SHOWN else None,
                    caption=doc["caption"],
                    alt_text=doc["alt_text"],
                    place=_place(doc, names),
                    created_at=doc["created_at"],
                )
            )
        out[post["_id"]] = shown
    return out


def _after(cursor: Cursor) -> dict[str, Any]:
    try:
        stamp = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {"$or": [{"created_at": {"$lt": stamp}}, {"created_at": stamp, "_id": {"$lt": last_id}}]}


async def grid(
    db: Database,
    page: PageParams,
    locale: str,
    *,
    user_id: uuid.UUID | None,
    place: PlaceRef | None,
) -> GridPage:
    """Photos of the community for one person or one place: only `visible` photos of `public`,
    visible posts, newest first."""
    if user_id is None and place is None:
        raise _invalid("user_id", "user_id_or_place_required")
    match: dict[str, Any] = {"post_id": {"$type": "binData"}, "status": "visible"}
    if user_id is not None:
        match["author_id"] = user_id
    if place is not None:
        match["place.kind"] = place.kind
        match["place.id"] = place.id
    if page.cursor is not None:
        match = {"$and": [match, _after(page.cursor)]}
    pipeline: list[dict[str, Any]] = [
        {"$match": match},
        {"$sort": {"created_at": -1, "_id": -1}},
        {"$lookup": {"from": POSTS, "localField": "post_id", "foreignField": "_id", "as": "post"}},
        {"$match": {"post.visibility": "public", "post.status": "visible"}},
        {"$limit": page.limit + 1},
        {"$project": {"post": 0}},
    ]
    docs = await (await db[PHOTOS].aggregate(pipeline)).to_list(page.limit + 1)
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    names = await _place_names(db, docs, locale)
    people = {
        u["_id"]: u
        async for u in db[m.USERS].find(
            {"_id": {"$in": list({d["author_id"] for d in docs})}}, {"display_name": 1, "avatar": 1}
        )
    }
    items = [
        GridPhoto(
            id=d["_id"],
            post_id=d["post_id"],
            urls=photos._urls(d["_id"]),
            caption=d["caption"],
            alt_text=d["alt_text"],
            place=_place(d, names),
            author=Author(
                id=d["author_id"],
                display_name=people.get(d["author_id"], {}).get("display_name", ""),
                avatar=people.get(d["author_id"], {}).get("avatar"),
            ),
            created_at=d["created_at"],
        )
        for d in docs
    ]
    next_cursor = (
        encode_cursor(docs[-1]["created_at"].isoformat(), docs[-1]["_id"]) if more else None
    )
    return GridPage(items=items, next_cursor=next_cursor)
