"""Uploads, processing, listing and deletion of photos."""

import asyncio
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.core.storage import Storage, storage
from montaro_api.modules.entitlements.service import ensure_below_cap, entitlements_of
from montaro_api.modules.photos import processing
from montaro_api.modules.photos.schema import (
    CONTENT_TYPES,
    PHOTO_UPLOADS,
    PHOTOS,
)
from montaro_api.modules.photos.schemas import (
    Author,
    CompleteIn,
    Credit,
    Location,
    MapPhotos,
    Photo,
    PhotoPage,
    UploadIn,
    Urls,
)
from montaro_api.modules.photos.settings import get_photo_settings
from montaro_api.modules.trust.service import TrustQuota

ROMANIA = ZoneInfo("Europe/Bucharest")
UPLOAD_TTL = timedelta(minutes=15)
MODERATOR_ROLES = ("moderator", "admin")
Enqueue = Callable[[str, str], Awaitable[None]]

# target type -> collection; the last three exist only when their module is installed.
TARGET_COLLECTIONS = {
    "trail": m.TRAILS,
    "poi": m.POIS,
    "report": "trail_reports",
    "hazard": "hazards",
    "marking_report": "marking_reports",
    "user": m.USERS,
}
OPTIONAL_TARGETS = ("report", "hazard", "marking_report")


def media() -> Storage:
    return storage("media")


def upload_key(upload_id: uuid.UUID) -> str:
    return f"uploads/{upload_id}"


def variant_key(photo_id: uuid.UUID, variant: str) -> str:
    return f"photos/{photo_id}/{variant}.webp"


def photo_keys(photo_id: uuid.UUID) -> list[str]:
    return [variant_key(photo_id, v) for v in processing.VARIANTS]


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def is_moderator(db: Database, user_id: uuid.UUID) -> bool:
    role = await db[m.USER_ROLES].find_one(
        {"user_id": user_id, "role": {"$in": list(MODERATOR_ROLES)}, "scope_type": None}
    )
    return role is not None


async def check_target(db: Database, target_type: str, target_id: uuid.UUID) -> None:
    invalid = AppError("invalid_target", 422, "The photo target does not exist.")
    collection = TARGET_COLLECTIONS[target_type]
    if target_type in OPTIONAL_TARGETS and not await db.list_collection_names(
        filter={"name": collection}
    ):
        raise invalid
    if await db[collection].find_one({"_id": target_id}, {"_id": 1}) is None:
        raise invalid


def _day_start(now: datetime) -> datetime:
    local = now.astimezone(ROMANIA)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


async def check_plan_limits(db: Database, user_id: uuid.UUID, today: int, retry_s: int) -> None:
    """The limits of the user's plan (#752): uploads per day and photos kept in total. A limit that
    is `None` (not yet set by the owner) throttles nothing."""
    ent = await entitlements_of(db, user_id)
    per_day = ent.limits["photo_uploads_per_day"]
    if per_day is not None and today >= per_day:
        raise AppError(
            "plan_limit_reached", 429, "You reached the daily photo upload limit of your plan.",
            {"limit": "photo_uploads_per_day", "value": per_day, "plan": ent.plan,
             "retry_after_s": retry_s},
            headers={"Retry-After": str(retry_s)},
        )  # fmt: skip
    if ent.limits["photo_uploads_max"] is not None:
        kept = await db[PHOTOS].count_documents(
            {"author_id": user_id, "status": {"$ne": "rejected"}}
        )
        ensure_below_cap(ent, "photo_uploads_max", kept)


async def create_upload(
    db: Database, user_id: uuid.UUID, payload: UploadIn, quota: TrustQuota | None = None
) -> tuple[Document, str]:
    """With `quota`, a new account has a stricter daily limit (#119)."""
    return await create_upload_for(
        db, user_id, payload.content_type, payload.size_bytes,
        payload.target.type, payload.target.id, quota,
    )  # fmt: skip


async def create_upload_for(
    db: Database,
    user_id: uuid.UUID,
    content_type: str,
    size_bytes: int,
    target_type: str,
    target_id: uuid.UUID,
    quota: TrustQuota | None = None,
) -> tuple[Document, str]:
    """The upload record and the presigned URL. The community uses it with target `user` (#1345)."""
    settings = get_photo_settings()
    if content_type not in CONTENT_TYPES:
        raise AppError("unsupported_media_type", 415, "Use JPEG, PNG, WebP or HEIC.")
    if size_bytes > settings.max_bytes:
        raise AppError("file_too_large", 413, "The photo is larger than 20 MB.")
    await check_target(db, target_type, target_id)

    now = m.now()
    if quota is not None:
        await quota.check_daily_limit(now)
    start = _day_start(now)
    today = await db[PHOTO_UPLOADS].count_documents(
        {"user_id": user_id, "created_at": {"$gte": start}}
    )
    retry = int((start + timedelta(days=1) - now).total_seconds())
    if today >= settings.daily_limit:
        raise AppError(
            "rate_limited", 429, "You reached the daily photo limit.",
            {"retry_after_s": retry}, headers={"Retry-After": str(retry)},
        )  # fmt: skip
    await check_plan_limits(db, user_id, today, retry)

    upload: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "content_type": content_type,
        "size_bytes": size_bytes,
        "target_type": target_type,
        "target_id": target_id,
        "status": "pending",
        "created_at": now.replace(microsecond=now.microsecond // 1000 * 1000),
        "expires_at": (now + UPLOAD_TTL).replace(
            microsecond=(now + UPLOAD_TTL).microsecond // 1000 * 1000
        ),
    }
    url = await media().presign_put(
        upload_key(upload["_id"]), content_type, int(UPLOAD_TTL.total_seconds())
    )
    await db[PHOTO_UPLOADS].insert_one(upload)
    return upload, url


async def complete_upload(
    db: Database,
    user_id: uuid.UUID,
    upload_id: uuid.UUID,
    payload: CompleteIn,
    enqueue: Enqueue,
    attach: Document | None = None,
) -> Document:
    """`attach` (the community only, #1345) turns an upload made for the user into a photo of a
    post: it replaces the target and adds the post fields. Such an upload cannot be completed
    without it, and a normal one cannot be completed with it."""
    not_found = AppError("upload_not_found", 422, "The upload does not exist.")
    claimed = await db[PHOTO_UPLOADS].find_one_and_update(
        {
            "_id": upload_id,
            "user_id": user_id,
            "status": "pending",
            "target_type": "user" if attach else {"$ne": "user"},
        },
        {"$set": {"status": "completed"}},
    )
    if claimed is None:
        raise not_found
    now = m.now()
    photo: Document = {
        "_id": uuid.uuid4(),
        "author_id": user_id,
        "upload_id": upload_id,
        "target_type": claimed["target_type"],
        "target_id": claimed["target_id"],
        "status": "processing",
        "source": "user",
        "size_bytes": None,
        "rejected_reason": None,
        "caption": payload.caption,
        "alt_text": payload.alt_text,
        "location": (
            {"type": "Point", "coordinates": [payload.location.lon, payload.location.lat]}
            if payload.location
            else None
        ),
        "taken_at": payload.taken_at,
        "created_at": now.replace(microsecond=now.microsecond // 1000 * 1000),
        "updated_at": now,
    }
    if payload.taken_at is not None and payload.taken_at.tzinfo is None:
        photo["taken_at"] = payload.taken_at.replace(tzinfo=m.now().tzinfo)
    if attach:
        photo.update(attach)
    await db[PHOTOS].insert_one(photo)
    try:
        await enqueue("process_photo", str(photo["_id"]))
    except Exception as exc:  # the job never started: undo, so nothing stays "processing"
        await db[PHOTOS].delete_one({"_id": photo["_id"]})
        await db[PHOTO_UPLOADS].update_one({"_id": upload_id}, {"$set": {"status": "pending"}})
        raise AppError("provider_unavailable", 502, "The photo could not be queued.") from exc
    return photo


async def _reject(db: Database, photo: Document, reason: str) -> str:
    await db[PHOTOS].update_one(
        {"_id": photo["_id"]},
        {"$set": {"status": "rejected", "rejected_reason": reason, "updated_at": m.now()}},
    )
    return "rejected"


async def process_photo(db: Database, photo_id: uuid.UUID, store: Storage | None = None) -> str:
    """Process the uploaded original; returns the final status. The original is always deleted."""
    store = store or media()
    settings = get_photo_settings()
    photo = await db[PHOTOS].find_one({"_id": photo_id, "status": "processing"})
    if photo is None:
        return "skipped"
    key = upload_key(photo["upload_id"])
    try:
        try:
            original = await store.get(key)
        except AppError as exc:
            if exc.code != "not_found":
                raise
            return await _reject(db, photo, "upload_missing")
        try:
            done = await asyncio.to_thread(
                processing.process,
                original,
                max_bytes=settings.max_bytes,
                max_pixels=settings.max_pixels,
            )
        except processing.RejectedError as exc:
            return await _reject(db, photo, exc.reason)
        for name, data in done.variants.items():
            await store.put(variant_key(photo_id, name), data, "image/webp")
    finally:
        # Originals are never kept. A storage error here is retried by nobody, so ignore it.
        try:
            await store.delete(key)
        except AppError:
            pass

    visible = await db[PHOTOS].count_documents(
        {"author_id": photo["author_id"], "status": "visible"}
    )
    status = "visible" if visible >= settings.visible_after else "pending_review"
    size = sum(len(data) for data in done.variants.values())
    await db[PHOTOS].update_one(
        {"_id": photo_id},
        {"$set": {"status": status, "size_bytes": size, "updated_at": m.now()}},
    )
    return status


# --- reading ---------------------------------------------------------------------------------


def _urls(photo_id: uuid.UUID) -> Urls:
    base = get_photo_settings().public_url.rstrip("/")
    return Urls(
        thumb_400=f"{base}/{variant_key(photo_id, 'thumb_400')}",
        medium_1024=f"{base}/{variant_key(photo_id, 'medium_1024')}",
        large_2048=f"{base}/{variant_key(photo_id, 'large_2048')}",
    )


def _location(point: dict[str, Any] | None) -> Location | None:
    if not point:
        return None
    return Location(lon=point["coordinates"][0], lat=point["coordinates"][1])


def _credit(credit: dict[str, Any] | None) -> Credit | None:
    if not credit:
        return None
    return Credit(
        provider=credit["provider"],
        source_url=credit["source_url"],
        author=credit.get("author"),
        author_url=credit.get("author_url"),
        license=credit["license"],
        license_url=credit.get("license_url"),
    )


def to_photo(doc: Document, author_name: str) -> Photo:
    point = doc["location"]
    credit = doc.get("credit")
    return Photo(
        id=doc["_id"],
        status=doc["status"],
        urls=_urls(doc["_id"]) if doc["status"] in ("visible", "pending_review") else None,
        caption=doc["caption"],
        alt_text=doc["alt_text"],
        author=Author(id=doc["author_id"], display_name=author_name),
        location=Location(lon=point["coordinates"][0], lat=point["coordinates"][1])
        if point
        else None,
        taken_at=doc["taken_at"],
        created_at=doc["created_at"],
        credit=_credit(credit),
        subject_location=_location(doc.get("subject_location")),
        heading=doc.get("heading"),
    )


def _millis(value: datetime) -> int:
    return int(value.timestamp() * 1000)


async def list_photos(
    db: Database,
    target_type: str,
    target_id: uuid.UUID,
    page: PageParams,
    viewer_id: uuid.UUID | None,
) -> PhotoPage:
    visible: list[dict[str, Any]] = [{"status": "visible"}]
    if viewer_id is not None:
        visible.append({"author_id": viewer_id})
    # An imported photo has one main target, but is also listed under every trail and place it is
    # linked to (#747).
    linked: list[dict[str, Any]] = [
        {"target_type": target_type, "target_id": target_id},
        {"links": {"$elemMatch": {"type": target_type, "id": target_id}}},
    ]
    query: dict[str, Any] = {"$and": [{"$or": linked}, {"$or": visible}]}
    if page.cursor is not None:
        after = _after(page.cursor)
        query = {"$and": [query, after]}
    docs = [
        d
        async for d in db[PHOTOS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    authors = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find({"_id": {"$in": list({d["author_id"] for d in docs})}})
    }
    items = [to_photo(d, authors.get(d["author_id"], "")) for d in docs]
    next_cursor = encode_cursor(_millis(docs[-1]["created_at"]), docs[-1]["_id"]) if more else None
    return PhotoPage(items=items, next_cursor=next_cursor)


MAP_PHOTOS_MAX = 300


async def list_map_photos(
    db: Database, west: float, south: float, east: float, north: float, limit: int
) -> MapPhotos:
    """Visible photos with a position inside the box, for the map layer (#749).

    Only `visible` photos: pending and rejected ones are never public. A user's photo has a
    position only when they agreed to share it (#753), so there is nothing else to filter on. The
    position shown is the subject's when the source gives it, else the camera's.
    """
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    inside = {"$geoWithin": {"$geometry": {"type": "Polygon", "coordinates": [ring]}}}
    query: dict[str, Any] = {
        "status": "visible",
        # Photos of reports and hazards belong to those reports, not to the public photo layer.
        "target_type": {"$in": ["trail", "poi", "area"]},
        "$or": [{"location": inside}, {"subject_location": inside}],
    }
    docs = [
        d
        async for d in db[PHOTOS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(limit + 1)
    ]
    truncated = len(docs) > limit
    docs = docs[:limit]
    authors = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find({"_id": {"$in": list({d["author_id"] for d in docs})}})
    }
    return MapPhotos(
        items=[to_photo(d, authors.get(d["author_id"], "")) for d in docs], truncated=truncated
    )


def _after(cursor: Cursor) -> dict[str, Any]:
    invalid = AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )  # fmt: skip
    try:
        when = datetime.fromtimestamp(int(cursor.k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor.id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise invalid from exc
    return {"$or": [{"created_at": {"$lt": when}}, {"created_at": when, "_id": {"$lt": last}}]}


async def delete_photo_objects(photo: Document, store: Storage | None = None) -> None:
    store = store or media()
    for key in [*photo_keys(photo["_id"]), upload_key(photo["upload_id"])]:
        await store.delete(key)


async def unlink_from_post(db: Database, photo: Document) -> None:
    """A photo of a community post is also removed from the post's ordered list (#1345)."""
    if photo.get("post_id") is not None:
        await db["community_posts"].update_one(
            {"_id": photo["post_id"]}, {"$pull": {"photo_ids": photo["_id"]}}
        )


async def delete_photo(db: Database, user_id: uuid.UUID, photo_id: uuid.UUID) -> None:
    photo = await db[PHOTOS].find_one({"_id": photo_id})
    if photo is None:
        raise AppError("not_found", 404, "Photo not found.")
    if photo["author_id"] != user_id and not await is_moderator(db, user_id):
        raise AppError("forbidden", 403, "You cannot delete this photo.")
    await delete_photo_objects(photo)
    await db[PHOTOS].delete_one({"_id": photo_id})
    await unlink_from_post(db, photo)
