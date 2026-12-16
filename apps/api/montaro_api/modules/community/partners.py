"""Tour partners (issue #1340): "Looking for tour partners" posts, requests to join and the
shared journal of a tour.

Privacy, in short:
- the post is visible to the people who follow the author unless the author made it `public`;
  a blocked person never sees it or can ask to join (both ways);
- the meeting place and the list of participants are shown only to the author and to the people
  the author accepted; everybody else sees how many places are left;
- nothing here uses a position: the meeting place is a text the author wrote;
- the shared journal exists only after the author turned it on, and only the author and the
  accepted people read and write in it; its photos never reach the public photo grid.
The app never says a trail is safe, and meeting people you do not know is on each person's own
responsibility (the interface says so before a request is sent).
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.background import together
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.community import partners_notifications as notices
from montaro_api.modules.community import post_photos, safety, service
from montaro_api.modules.community.partners_schema import (
    MAX_DAYS_AHEAD,
    TOUR_JOURNAL,
    TOUR_POSTS,
    TOUR_REQUESTS,
)
from montaro_api.modules.community.partners_schemas import (
    JoinRequest,
    JoinRequestPage,
    JournalEntry,
    JournalPage,
    MyRequest,
    Participant,
    Tour,
    TourCreate,
    TourPage,
    TourPatch,
    TrailRef,
)
from montaro_api.modules.community.schemas import PostPhotoIn
from montaro_api.modules.trail_reports.service import today
from montaro_api.modules.trails.service import display_name as trail_name


def _stored(day: date) -> datetime:
    return datetime.combine(day, time(), tzinfo=UTC)


def _not_found() -> AppError:
    return AppError("not_found", 404, "Tour not found.")


def _conflict(code: str, message: str) -> AppError:
    return AppError(code, 409, message)


def _check_day(day: date) -> None:
    current = today()
    if day < current:
        raise service._invalid("day", "in_past")
    if day > current + timedelta(days=MAX_DAYS_AHEAD):
        raise service._invalid("day", "too_far")


# --- who sees what ------------------------------------------------------------------------------


async def _my_tour_ids(db: Database, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        await db[TOUR_REQUESTS].distinct(
            "tour_id", {"user_id": user_id, "status": {"$in": ["pending", "accepted"]}}
        )
    )


async def _visible_to(db: Database, viewer_id: uuid.UUID) -> Document:
    """The author sees their own posts always; the others only the visible ones that are public,
    or that follow the author, or that they asked to join. Blocks work both ways."""
    followed, mine, blocked = await together(
        service._followed_ids(db, viewer_id),
        _my_tour_ids(db, viewer_id),
        safety.blocked_between(db, viewer_id),
    )
    shown: Document = {"moderation_status": "visible"}
    query: Document = {
        "$or": [
            {"author_id": viewer_id},
            {**shown, "visibility": "public"},
            {**shown, "visibility": "followers", "author_id": {"$in": followed}},
            {**shown, "_id": {"$in": mine}},
        ]
    }
    if blocked:
        return {"$and": [{"author_id": {"$nin": blocked}}, query]}
    return query


async def _load_visible(db: Database, tour_id: uuid.UUID, viewer_id: uuid.UUID) -> Document:
    tour = await db[TOUR_POSTS].find_one(
        {"$and": [{"_id": tour_id}, await _visible_to(db, viewer_id)]}
    )
    if tour is None:
        raise _not_found()
    return tour


async def _load_own(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    tour = await db[TOUR_POSTS].find_one({"_id": tour_id, "author_id": user_id})
    if tour is None:
        raise _not_found()
    return tour


def _closed_to_requests(tour: Document) -> bool:
    return (
        tour["status"] != "open"
        or tour["moderation_status"] != "visible"
        or tour["accepted_count"] >= tour["spots"]
        or tour["day"].date() < today()
    )


async def _is_participant(db: Database, tour: Document, user_id: uuid.UUID) -> bool:
    if tour["author_id"] == user_id:
        return True
    found = await db[TOUR_REQUESTS].find_one(
        {"tour_id": tour["_id"], "user_id": user_id, "status": "accepted"}, {"_id": 1}
    )
    return found is not None


# --- answers ------------------------------------------------------------------------------------


async def _to_tours(
    db: Database, docs: list[Document], viewer_id: uuid.UUID, locale: str
) -> list[Tour]:
    if not docs:
        return []
    tour_ids = [d["_id"] for d in docs]
    requests, trail_docs = await together(
        db[TOUR_REQUESTS]
        .find({"tour_id": {"$in": tour_ids}, "user_id": viewer_id})
        .to_list(None),
        db[m.TRAILS]
        .find({"_id": {"$in": list({d["trail_id"] for d in docs})}}, service.TRAIL_NAME_FIELDS)
        .to_list(None),
    )
    mine = {r["tour_id"]: r for r in requests}
    trails = {t["_id"]: t for t in trail_docs}
    # The people of the tours the viewer is part of (as author or accepted).
    shared_ids = [
        d["_id"]
        for d in docs
        if d["author_id"] == viewer_id or (mine.get(d["_id"]) or {}).get("status") == "accepted"
    ]
    accepted: dict[uuid.UUID, list[uuid.UUID]] = {i: [] for i in shared_ids}
    if shared_ids:
        async for r in db[TOUR_REQUESTS].find(
            {"tour_id": {"$in": shared_ids}, "status": "accepted"}
        ).sort([("updated_at", 1), ("_id", 1)]):
            accepted[r["tour_id"]].append(r["user_id"])
    people = {d["author_id"] for d in docs} | {i for ids in accepted.values() for i in ids}
    authors = await service._authors(db, people)
    out: list[Tour] = []
    for doc in docs:
        request = mine.get(doc["_id"])
        is_author = doc["author_id"] == viewer_id
        shared = doc["_id"] in accepted
        trail = trails.get(doc["trail_id"])
        place = doc.get("meeting_place")
        out.append(
            Tour(
                id=doc["_id"],
                author=service._author(authors, doc["author_id"]),
                trail=TrailRef(
                    id=doc["trail_id"],
                    name=trail_name(trail, locale) if trail else None,
                    slug=trail.get("slug") if trail else None,
                ),
                county_id=doc.get("county_id"),
                day=doc["day"].date(),
                level=doc["level"],
                spots=doc["spots"],
                accepted_count=doc["accepted_count"],
                spots_left=max(doc["spots"] - doc["accepted_count"], 0),
                text=doc["text"],
                visibility=doc["visibility"],
                status=doc["status"],
                closed_to_requests=_closed_to_requests(doc),
                moderation_status=doc["moderation_status"],
                journal_enabled=doc["journal_enabled"],
                is_author=is_author,
                is_participant=shared,
                meeting_place=place if shared else None,
                meeting_place_set=bool(place),
                participants=(
                    [
                        Participant(user=service._author(authors, doc["author_id"]), is_author=True),
                        *(
                            Participant(user=service._author(authors, i), is_author=False)
                            for i in accepted[doc["_id"]]
                        ),
                    ]
                    if shared
                    else None
                ),
                my_request=(
                    MyRequest(
                        id=request["_id"],
                        status=request["status"],
                        message=request.get("message"),
                        created_at=request["created_at"],
                    )
                    if request
                    else None
                ),
                created_at=doc["created_at"],
                updated_at=doc["updated_at"],
            )
        )
    return out


async def _one(db: Database, doc: Document, viewer_id: uuid.UUID, locale: str) -> Tour:
    return (await _to_tours(db, [doc], viewer_id, locale))[0]


# --- tours --------------------------------------------------------------------------------------


async def create_tour(
    db: Database, user_id: uuid.UUID, payload: TourCreate, locale: str
) -> Tour:
    await safety.check_new_tour(db, user_id, f"{payload.text}\n{payload.meeting_place or ''}")
    _check_day(payload.day)
    trail = await db[m.TRAILS].find_one({"_id": payload.trail_id, "status": "active"})
    if trail is None:
        raise service._invalid("trail_id", "not_found")
    now = service._now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "author_id": user_id,
        "trail_id": payload.trail_id,
        "county_id": await service._county_of_trail(db, payload.trail_id),
        "day": _stored(payload.day),
        "level": payload.level,
        "spots": payload.spots,
        "accepted_count": 0,
        "text": payload.text,
        "meeting_place": payload.meeting_place or None,
        "visibility": payload.visibility,
        "status": "open",
        "moderation_status": "visible",
        "journal_enabled": False,
        "created_at": now,
        "updated_at": now,
    }
    await db[TOUR_POSTS].insert_one(doc)
    return await _one(db, doc, user_id, locale)


async def get_tour(db: Database, viewer_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    return await _one(db, await _load_visible(db, tour_id, viewer_id), viewer_id, locale)


async def list_tours(
    db: Database,
    viewer_id: uuid.UUID,
    page: PageParams,
    locale: str,
    *,
    scope: str,
    trail_id: uuid.UUID | None,
    level: str | None,
    county_id: uuid.UUID | None,
) -> TourPage:
    """`open`: tours that still take requests, soonest first. `mine`: the tours the caller
    announced or asked to join, whatever their day."""
    visible, my_tours = await together(
        _visible_to(db, viewer_id), _my_tour_ids(db, viewer_id)
    )
    clauses: list[Document] = [visible]
    if scope == "mine":
        clauses.append(
            {
                "$or": [
                    {"author_id": viewer_id},
                    {"_id": {"$in": my_tours}},
                ]
            }
        )
    else:
        clauses.append(
            {
                "status": "open",
                "day": {"$gte": _stored(today())},
                "$expr": {"$lt": ["$accepted_count", "$spots"]},
            }
        )
    if trail_id is not None:
        clauses.append({"trail_id": trail_id})
    if level is not None:
        clauses.append({"level": level})
    if county_id is not None:
        clauses.append({"county_id": county_id})
    if page.cursor is not None:
        clauses.append(service._after(page.cursor, "day", 1))
    docs = (
        await db[TOUR_POSTS]
        .find({"$and": clauses})
        .sort([("day", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(page.limit + 1)
    )
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    next_cursor = encode_cursor(docs[-1]["day"].isoformat(), docs[-1]["_id"]) if more else None
    return TourPage(items=await _to_tours(db, docs, viewer_id, locale), next_cursor=next_cursor)


async def update_tour(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, patch: TourPatch, locale: str
) -> Tour:
    tour = await _load_own(db, tour_id, user_id)
    sent = patch.model_fields_set
    changes: Document = {}
    if "text" in sent and patch.text is not None:
        safety.check_text_shape(patch.text)
        changes["text"] = patch.text
    if "meeting_place" in sent:
        safety.check_text_shape(patch.meeting_place or "")
        changes["meeting_place"] = patch.meeting_place or None
    for field in ("level", "visibility", "journal_enabled"):
        if field in sent and getattr(patch, field) is not None:
            changes[field] = getattr(patch, field)
    if "day" in sent and patch.day is not None:
        _check_day(patch.day)
        changes["day"] = _stored(patch.day)
    if "spots" in sent and patch.spots is not None:
        if patch.spots < tour["accepted_count"]:
            raise service._invalid("spots", "below_accepted")
        changes["spots"] = patch.spots
    cancelled = False
    if "status" in sent and patch.status is not None and patch.status != tour["status"]:
        if tour["status"] == "cancelled":
            raise _conflict("tour_cancelled", "A cancelled tour cannot be opened again.")
        if patch.status == "open" and tour["day"].date() < today():
            raise _conflict("tour_past", "The day of this tour has passed.")
        changes["status"] = patch.status
        cancelled = patch.status == "cancelled"
    if changes:
        await db[TOUR_POSTS].update_one({"_id": tour_id}, {"$set": m.touch(changes)})
        tour = await _load_own(db, tour_id, user_id)
    if cancelled:
        async for r in db[TOUR_REQUESTS].find(
            {"tour_id": tour_id, "status": {"$in": ["pending", "accepted"]}}
        ):
            await notices.notify_cancelled(db, user_id, r["user_id"], tour)
    return await _one(db, tour, user_id, locale)


async def delete_tour_by_id(db: Database, tour_id: uuid.UUID) -> None:
    """Deletes a tour with its requests and its journal (and the photos of the journal)."""
    for entry_id in await db[TOUR_JOURNAL].distinct("_id", {"tour_id": tour_id}):
        await post_photos.delete_for_post(db, entry_id)
    await db[TOUR_JOURNAL].delete_many({"tour_id": tour_id})
    await db[TOUR_REQUESTS].delete_many({"tour_id": tour_id})
    await db[TOUR_POSTS].delete_one({"_id": tour_id})


async def delete_tour(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID) -> None:
    await _load_own(db, tour_id, user_id)
    await delete_tour_by_id(db, tour_id)


# --- requests -----------------------------------------------------------------------------------


async def request_join(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, message: str, locale: str
) -> Tour:
    await safety.check_new_join_request(db, user_id, message)
    tour = await _load_visible(db, tour_id, user_id)
    if tour["author_id"] == user_id:
        raise AppError("cannot_join_own", 422, "You cannot join your own tour.")
    if _closed_to_requests(tour):
        raise _conflict("tour_closed", "This tour does not take requests anymore.")
    now = service._now()
    existing = await db[TOUR_REQUESTS].find_one({"tour_id": tour_id, "user_id": user_id})
    if existing is not None:
        if existing["status"] != "withdrawn":
            raise _conflict("already_requested", "You already asked to join this tour.")
        await db[TOUR_REQUESTS].update_one(
            {"_id": existing["_id"], "status": "withdrawn"},
            {"$set": {"status": "pending", "message": message or None, "updated_at": now}},
        )
    else:
        try:
            await db[TOUR_REQUESTS].insert_one(
                {
                    "_id": uuid.uuid4(),
                    "tour_id": tour_id,
                    "user_id": user_id,
                    "message": message or None,
                    "status": "pending",
                    "created_at": now,
                    "updated_at": now,
                }
            )
        except DuplicateKeyError as exc:  # two requests at once
            raise _conflict("already_requested", "You already asked to join this tour.") from exc
    await notices.notify_join_request(db, user_id, tour)
    return await _one(db, tour, user_id, locale)


async def withdraw(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    """The person leaves the tour or takes the request back; an accepted place is freed."""
    tour = await _load_visible(db, tour_id, user_id)
    request = await db[TOUR_REQUESTS].find_one(
        {"tour_id": tour_id, "user_id": user_id, "status": {"$in": ["pending", "accepted"]}}
    )
    if request is None:
        raise AppError("not_found", 404, "Request not found.")
    changed = await db[TOUR_REQUESTS].update_one(
        {"_id": request["_id"], "status": request["status"]},
        {"$set": {"status": "withdrawn", "updated_at": service._now()}},
    )
    if changed.modified_count and request["status"] == "accepted":
        await _release_place(db, tour_id)
    return await _one(db, await _load_visible(db, tour_id, user_id), user_id, locale)


async def _release_place(db: Database, tour_id: uuid.UUID) -> None:
    await db[TOUR_POSTS].update_one(
        {"_id": tour_id, "accepted_count": {"$gt": 0}}, {"$inc": {"accepted_count": -1}}
    )


async def list_requests(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, page: PageParams
) -> JoinRequestPage:
    """For the author: who asked, oldest first. Withdrawn requests are not listed."""
    await _load_own(db, tour_id, user_id)
    blocked = await safety.blocked_between(db, user_id)
    query: Document = {"tour_id": tour_id, "status": {"$ne": "withdrawn"}}
    if blocked:
        query["user_id"] = {"$nin": blocked}
    if page.cursor is not None:
        query = {"$and": [query, service._after(page.cursor, "created_at", 1)]}
    docs = (
        await db[TOUR_REQUESTS]
        .find(query)
        .sort([("created_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(page.limit + 1)
    )
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    authors = await service._authors(db, {d["user_id"] for d in docs})
    items = [
        JoinRequest(
            id=d["_id"],
            tour_id=tour_id,
            user=service._author(authors, d["user_id"]),
            message=d.get("message"),
            status=d["status"],
            created_at=d["created_at"],
            updated_at=d["updated_at"],
        )
        for d in docs
    ]
    next_cursor = encode_cursor(docs[-1]["created_at"].isoformat(), docs[-1]["_id"]) if more else None
    return JoinRequestPage(items=items, next_cursor=next_cursor)


async def decide(
    db: Database,
    user_id: uuid.UUID,
    tour_id: uuid.UUID,
    request_id: uuid.UUID,
    status: str,
) -> JoinRequest:
    """The author accepts or declines. Accepting takes a place atomically: when the places are
    gone the answer is `409 tour_full` and nothing changes. Declining an accepted person removes
    them from the tour and frees the place."""
    tour = await _load_own(db, tour_id, user_id)
    request = await db[TOUR_REQUESTS].find_one({"_id": request_id, "tour_id": tour_id})
    if request is None or request["status"] not in ("pending", "accepted"):
        raise AppError("not_found", 404, "Request not found.")
    if await safety.is_blocked_between(db, user_id, request["user_id"]):
        raise AppError("not_found", 404, "Request not found.")
    if status == request["status"]:
        pass  # repeated request
    elif status == "accepted":
        if tour["status"] != "open" or tour["day"].date() < today():
            raise _conflict("tour_closed", "This tour does not take people anymore.")
        reserved = await db[TOUR_POSTS].find_one_and_update(
            {"_id": tour_id, "$expr": {"$lt": ["$accepted_count", "$spots"]}},
            {"$inc": {"accepted_count": 1}},
            return_document=ReturnDocument.AFTER,
        )
        if reserved is None:
            raise _conflict("tour_full", "All the places are taken.")
        changed = await db[TOUR_REQUESTS].update_one(
            {"_id": request_id, "status": "pending"},
            {"$set": {"status": "accepted", "updated_at": service._now()}},
        )
        if not changed.modified_count:
            await _release_place(db, tour_id)
            raise _conflict("not_pending", "The request was changed meanwhile.")
        await notices.notify_decision(db, user_id, request["user_id"], tour, True)
    else:
        was = request["status"]
        changed = await db[TOUR_REQUESTS].update_one(
            {"_id": request_id, "status": was},
            {"$set": {"status": "declined", "updated_at": service._now()}},
        )
        if changed.modified_count:
            if was == "accepted":
                await _release_place(db, tour_id)
            await notices.notify_decision(db, user_id, request["user_id"], tour, False)
    fresh = await db[TOUR_REQUESTS].find_one({"_id": request_id})
    assert fresh is not None  # noqa: S101 - found above
    authors = await service._authors(db, {fresh["user_id"]})
    return JoinRequest(
        id=fresh["_id"],
        tour_id=tour_id,
        user=service._author(authors, fresh["user_id"]),
        message=fresh.get("message"),
        status=fresh["status"],
        created_at=fresh["created_at"],
        updated_at=fresh["updated_at"],
    )


# --- shared journal -----------------------------------------------------------------------------


async def _journal_tour(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID) -> Document:
    """The tour, for a person who is part of it, with the journal turned on."""
    tour = await _load_visible(db, tour_id, user_id)
    if not await _is_participant(db, tour, user_id):
        raise AppError("not_a_participant", 403, "Only the people of this tour can use its journal.")
    if not tour["journal_enabled"]:
        raise _conflict("journal_disabled", "The author did not turn the shared journal on.")
    return tour


async def list_journal(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, page: PageParams, locale: str
) -> JournalPage:
    await _journal_tour(db, user_id, tour_id)
    blocked = await safety.blocked_between(db, user_id)
    query: Document = {"tour_id": tour_id}
    if blocked:
        query["author_id"] = {"$nin": blocked}
    if page.cursor is not None:
        query = {"$and": [query, service._after(page.cursor, "created_at", 1)]}
    docs = (
        await db[TOUR_JOURNAL]
        .find(query)
        .sort([("created_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(page.limit + 1)
    )
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    authors = await service._authors(db, {d["author_id"] for d in docs})
    photos = await post_photos.photos_of_posts(db, docs, user_id, locale)
    items = [
        JournalEntry(
            id=d["_id"],
            tour_id=tour_id,
            author=service._author(authors, d["author_id"]),
            text=d["text"],
            photos=photos.get(d["_id"], []),
            mine=d["author_id"] == user_id,
            created_at=d["created_at"],
        )
        for d in docs
    ]
    next_cursor = encode_cursor(docs[-1]["created_at"].isoformat(), docs[-1]["_id"]) if more else None
    return JournalPage(items=items, next_cursor=next_cursor)


async def add_entry(
    db: Database,
    user_id: uuid.UUID,
    tour_id: uuid.UUID,
    text: str,
    photos: list[PostPhotoIn],
    locale: str,
) -> JournalEntry:
    """A note and/or photos. Photos are processed first: if one fails nothing is added."""
    await safety.check_new_note(db, user_id, text)
    tour = await _journal_tour(db, user_id, tour_id)
    if tour["status"] == "cancelled":
        raise _conflict("tour_cancelled", "This tour was cancelled.")
    if tour["day"].date() > today():
        raise _conflict("tour_not_started", "The journal opens on the day of the tour.")
    if not text and not photos:
        raise service._invalid("text", "required")
    entry_id = uuid.uuid4()
    photo_ids = await post_photos.attach(db, user_id, entry_id, photos)
    doc: Document = {
        "_id": entry_id,
        "tour_id": tour_id,
        "author_id": user_id,
        "text": text,
        "photo_ids": photo_ids,
        "created_at": service._now(),
    }
    try:
        await db[TOUR_JOURNAL].insert_one(doc)
    except BaseException:
        await post_photos.discard(db, photo_ids)
        raise
    authors = await service._authors(db, {user_id})
    shown = await post_photos.photos_of_posts(db, [doc], user_id, locale)
    return JournalEntry(
        id=entry_id,
        tour_id=tour_id,
        author=service._author(authors, user_id),
        text=text,
        photos=shown.get(entry_id, []),
        mine=True,
        created_at=doc["created_at"],
    )


async def delete_entry_by_id(db: Database, entry_id: uuid.UUID) -> None:
    await post_photos.delete_for_post(db, entry_id)
    await db[TOUR_JOURNAL].delete_one({"_id": entry_id})


async def delete_entry(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, entry_id: uuid.UUID
) -> None:
    """A person removes their own entry; the author of the tour removes any entry."""
    tour = await _load_visible(db, tour_id, user_id)
    entry = await db[TOUR_JOURNAL].find_one({"_id": entry_id, "tour_id": tour_id})
    if entry is None or user_id not in (entry["author_id"], tour["author_id"]):
        raise AppError("not_found", 404, "Entry not found.")
    await delete_entry_by_id(db, entry_id)


# --- account deletion and export ----------------------------------------------------------------


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    """The person's tours go with their requests and journals; their requests on other tours
    go too (a freed place is given back); their journal entries on other tours are deleted."""
    for tour_id in await db[TOUR_POSTS].distinct("_id", {"author_id": user_id}):
        await delete_tour_by_id(db, tour_id)
    async for request in db[TOUR_REQUESTS].find({"user_id": user_id}):
        await db[TOUR_REQUESTS].delete_one({"_id": request["_id"]})
        if request["status"] == "accepted":
            await _release_place(db, request["tour_id"])
    for entry_id in await db[TOUR_JOURNAL].distinct("_id", {"author_id": user_id}):
        await delete_entry_by_id(db, entry_id)


def _iso(value: datetime) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The person's tours (with the meeting place, as they wrote it), their requests and their
    journal entries. Other people appear only as ids."""
    tours = await db[TOUR_POSTS].find({"author_id": user_id}).sort("created_at", 1).to_list(None)
    requests = await db[TOUR_REQUESTS].find({"user_id": user_id}).sort("created_at", 1).to_list(None)
    entries = await db[TOUR_JOURNAL].find({"author_id": user_id}).sort("created_at", 1).to_list(None)
    return {
        "tour_posts": [
            {
                "id": str(t["_id"]),
                "trail_id": str(t["trail_id"]),
                "day": t["day"].date().isoformat(),
                "level": t["level"],
                "spots": t["spots"],
                "text": t["text"],
                "meeting_place": t.get("meeting_place"),
                "visibility": t["visibility"],
                "status": t["status"],
                "journal_enabled": t["journal_enabled"],
                "created_at": _iso(t["created_at"]),
            }
            for t in tours
        ],
        "tour_requests": [
            {
                "tour_id": str(r["tour_id"]),
                "message": r.get("message"),
                "status": r["status"],
                "created_at": _iso(r["created_at"]),
            }
            for r in requests
        ],
        "tour_journal": [
            {
                "id": str(e["_id"]),
                "tour_id": str(e["tour_id"]),
                "text": e["text"],
                "photo_ids": [str(i) for i in e["photo_ids"]],
                "created_at": _iso(e["created_at"]),
            }
            for e in entries
        ],
    }
