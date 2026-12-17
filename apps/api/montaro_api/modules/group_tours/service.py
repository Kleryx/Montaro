"""Guided tours (#1244, from the public group tours of #1040): only verified guides create them;
people ask for a seat and the guide confirms or declines; the chat and the reports.

Privacy: a tour is seen by others only after the organizer publishes it. Participants never share
a position here (nothing in this module stores one). The organizer sees the display names and the
declared levels of the people who asked for a seat; everyone else sees only how many seats are
left. The chat is for the organizer and the confirmed participants of a tour. Muntaro does not
charge anything: the price is shown and the guide collects it directly. Nothing marks a tour as safe: the difficulty is
declared by the organizer and the web page says so.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta

from pydantic import BaseModel
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from shapely.geometry import shape

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.group_tours.schema import (
    AUTO_HIDE_AT,
    GROUP_TOUR_MESSAGES,
    GROUP_TOUR_PARTICIPANTS,
    GROUP_TOUR_REPORTS,
    GROUP_TOURS,
    LEVELS,
)
from montaro_api.modules.photos.covers import covers_for
from montaro_api.modules.guide_applications.schema import GUIDE_APPLICATIONS
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.group_tours.schemas import (
    DecisionIn,
    GuideStatus,
    JoinIn,
    Message,
    MessageIn,
    MessagePage,
    Participant,
    Person,
    PlanRef,
    ReportIn,
    ReportItem,
    ReportPage,
    Tour,
    TourCreate,
    TourPage,
    TrailRef,
)
from montaro_api.modules.trails.service import display_name as trail_display_name

# A rough box around Romania: Montaro covers Romania only.
LAT_RANGE = (43.4, 48.4)
LON_RANGE = (20.1, 29.9)
# A tour can be created at most this far ahead.
MAX_AHEAD = timedelta(days=366)


def _now() -> datetime:
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found(what: str = "Tour") -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _invalid(field: str, code: str) -> AppError:
    return AppError("validation_error", 422, "The request is not valid.", details={field: code})


# --- verified guides ----------------------------------------------------------------------------


def _confirmed(doc: Document) -> bool:
    """Seats written before #1244 have no status and are confirmed."""
    return doc.get("status", "confirmed") == "confirmed"


async def verified_since(db: Database, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, datetime]:
    """When the verification of each guide was approved; people without an approved application
    (never applied, refused, revoked) are not in the answer."""
    if not user_ids:
        return {}
    rows = db[GUIDE_APPLICATIONS].find(
        {"user_id": {"$in": list(user_ids)}, "status": "approved", "verified_at": {"$ne": None}},
        {"user_id": 1, "verified_at": 1},
    )
    return {r["user_id"]: r["verified_at"] async for r in rows}


async def guide_status(db: Database, user_id: uuid.UUID) -> GuideStatus:
    since = (await verified_since(db, {user_id})).get(user_id)
    return GuideStatus(verified=since is not None, verified_at=since)


async def _require_guide(db: Database, user_id: uuid.UUID) -> None:
    """Checked here, not only in the interface: any other account gets 403."""
    if user_id not in await verified_since(db, {user_id}):
        raise AppError(
            "guide_verification_required",
            403,
            "Only verified guides can organize guided tours.",
        )


# --- building answers ---------------------------------------------------------------------------


async def _names(db: Database, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    return {
        u["_id"]: u.get("display_name") or ""
        async for u in db[m.USERS].find({"_id": {"$in": list(user_ids)}}, {"display_name": 1})
    }


# ~30 m at the latitude of Romania: enough for a route drawn on an overview map.
_SIMPLIFY_DEG = 0.0003


def _simple_line(geom: Document | None) -> list[list[list[float]]] | None:
    """The trail's line simplified for an overview map, as lon/lat pairs per part."""
    if not geom:
        return None
    simple = shape(geom).simplify(_SIMPLIFY_DEG, preserve_topology=False)
    parts = getattr(simple, "geoms", [simple])
    return [[[round(x, 5), round(y, 5)] for x, y, *_ in part.coords] for part in parts if not part.is_empty]


async def _build(db: Database, tours: list[Document], user_id: uuid.UUID, locale: str) -> list[Tour]:
    if not tours:
        return []
    tour_ids = [t["_id"] for t in tours]
    names = await _names(db, {t["organizer_id"] for t in tours})
    avatars = {
        u["_id"]: u.get("avatar")
        async for u in db[m.USERS].find(
            {"_id": {"$in": list({t["organizer_id"] for t in tours})}}, {"avatar": 1}
        )
    }
    guides = await verified_since(db, {t["organizer_id"] for t in tours})
    plan_ids = [t["plan_id"] for t in tours if t.get("plan_id")]
    plans = {
        p["_id"]: p["name"]
        async for p in db[PLANS].find({"_id": {"$in": plan_ids}}, {"name": 1}) if plan_ids
    }
    trail_ids = [t["trail_id"] for t in tours if t["trail_id"]]
    trails = {
        t["_id"]: t async for t in db[m.TRAILS].find({"_id": {"$in": trail_ids}}) if trail_ids
    }
    covers = await covers_for(db, list(trails))
    mine = {
        p["tour_id"]: p
        async for p in db[GROUP_TOUR_PARTICIPANTS].find(
            {"tour_id": {"$in": tour_ids}, "user_id": user_id}
        )
    }
    organized = [t["_id"] for t in tours if t["organizer_id"] == user_id]
    details: dict[uuid.UUID, list[Document]] = {}
    if organized:
        async for p in (
            db[GROUP_TOUR_PARTICIPANTS]
            .find({"tour_id": {"$in": organized}})
            .sort([("joined_at", 1), ("_id", 1)])
        ):
            details.setdefault(p["tour_id"], []).append(p)
    people = await _names(db, {p["user_id"] for rows in details.values() for p in rows})
    out: list[Tour] = []
    for t in tours:
        trail = trails.get(t["trail_id"]) if t["trail_id"] else None
        is_organizer = t["organizer_id"] == user_id
        rows = details.get(t["_id"], [])
        seats = [p for p in rows if _confirmed(p)]
        my = mine.get(t["_id"])
        plan_id = t.get("plan_id")
        out.append(
            Tour(
                id=t["_id"],
                title=t["title"],
                organizer=Person(
                    id=t["organizer_id"],
                    display_name=names.get(t["organizer_id"], ""),
                    avatar=avatars.get(t["organizer_id"]),
                ),
                guide_verified_at=guides.get(t["organizer_id"]),
                trail=TrailRef(
                    id=trail["_id"],
                    name=trail_display_name(trail, locale),
                    slug=trail.get("slug"),
                    length_m=trail.get("length_m"),
                    ascent_m=trail.get("ascent_m"),
                    duration_s=trail.get("duration_s"),
                    line=_simple_line(trail.get("geom")),
                    cover=covers.get(trail["_id"]),
                )
                if trail
                else None,
                plan=PlanRef(id=plan_id, name=plans[plan_id]) if plan_id in plans else None,
                start_at=t["start_at"],
                meeting_point=t["meeting_point"],
                difficulty=t["difficulty"],
                required_level=t.get("required_level"),
                language=t.get("language"),
                capacity=t["capacity"],
                participant_count=t["participant_count"],
                seats_left=max(t["capacity"] - t["participant_count"], 0),
                cost=t["cost"],
                included=t.get("included"),
                gear=t["gear"],
                description=t["description"],
                status=t["status"],
                is_organizer=is_organizer,
                joined=my is not None and _confirmed(my),
                my_status=my.get("status", "confirmed") if my else None,
                my_level=my["level"] if my else None,
                participants=[
                    Participant(
                        user_id=p["user_id"],
                        display_name=people.get(p["user_id"], ""),
                        level=p["level"],
                        status=p.get("status", "confirmed"),
                        joined_at=p["joined_at"],
                    )
                    for p in rows
                ]
                if is_organizer
                else None,
                pending_count=sum(1 for p in rows if p.get("status") == "pending")
                if is_organizer
                else None,
                levels={lv: sum(1 for p in seats if p["level"] == lv) for lv in LEVELS}
                if is_organizer
                else None,
            )
        )
    return out


async def _load(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    """A tour the user may see: published ones, and the organizer's own at any status."""
    tour = await db[GROUP_TOURS].find_one({"_id": tour_id})
    if tour is None:
        raise _not_found()
    if tour["organizer_id"] == user_id:
        return tour
    if tour["status"] == "published":
        return tour
    if tour["status"] in ("cancelled",) and await _is_participant(db, tour_id, user_id):
        return tour
    raise _not_found()


async def _is_participant(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """A confirmed seat: a request still waiting, or declined, is not a participant."""
    return (
        await db[GROUP_TOUR_PARTICIPANTS].find_one(
            {"tour_id": tour_id, "user_id": user_id, "status": {"$nin": ["pending", "declined"]}},
            {"_id": 1},
        )
        is not None
    )


# --- listing and reading ------------------------------------------------------------------------


def _after(cursor: Cursor) -> Document:
    try:
        start_at = datetime.fromisoformat(str(cursor.k))
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {
        "$or": [{"start_at": {"$gt": start_at}}, {"start_at": start_at, "_id": {"$gt": last_id}}]
    }


class TourFilters(BaseModel):
    """Filters of the list: dates are calendar days (inclusive, UTC), the price is per person."""

    date_from: date | None = None
    date_to: date | None = None
    area_id: uuid.UUID | None = None
    free: bool = False
    price_max: float | None = None
    currency: str = "RON"
    seats: bool = False
    organizer_id: uuid.UUID | None = None


def _filter_query(f: TourFilters) -> Document:
    now = _now()
    start: Document = {"$gte": now}
    if f.date_from is not None:
        start["$gte"] = max(now, datetime.combine(f.date_from, time.min, tzinfo=UTC))
    if f.date_to is not None:
        start["$lt"] = datetime.combine(f.date_to + timedelta(days=1), time.min, tzinfo=UTC)
    query: Document = {"status": "published", "start_at": start}
    if f.area_id is not None:
        query["area_ids"] = f.area_id
    if f.organizer_id is not None:
        query["organizer_id"] = f.organizer_id
    if f.free:
        query["cost.amount"] = 0
    elif f.price_max is not None:
        query["cost.currency"] = f.currency
        query["cost.amount"] = {"$lte": f.price_max}
    if f.seats:
        query["$expr"] = {"$lt": ["$participant_count", "$capacity"]}
    return query


async def list_public(
    db: Database,
    user_id: uuid.UUID,
    page: PageParams,
    locale: str,
    filters: TourFilters | None = None,
) -> TourPage:
    """Published tours that have not started yet, soonest first."""
    query = _filter_query(filters or TourFilters())
    if page.cursor:
        query = {"$and": [query, _after(page.cursor)]}
    rows = (
        await db[GROUP_TOURS]
        .find(query)
        .sort([("start_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["start_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return TourPage(items=await _build(db, rows, user_id, locale), next_cursor=next_cursor)


async def list_mine(db: Database, user_id: uuid.UUID, locale: str) -> TourPage:
    """The tours the user organizes (any status) or has joined."""
    joined = await db[GROUP_TOUR_PARTICIPANTS].distinct("tour_id", {"user_id": user_id})
    rows = (
        await db[GROUP_TOURS]
        .find({"$or": [{"organizer_id": user_id}, {"_id": {"$in": joined}}]})
        .sort([("start_at", -1), ("_id", -1)])
        .limit(100)
        .to_list(None)
    )
    rows = [t for t in rows if t["organizer_id"] == user_id or t["status"] != "hidden"]
    return TourPage(items=await _build(db, rows, user_id, locale), next_cursor=None)


async def get(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID, locale: str) -> Tour:
    tour = await _load(db, tour_id, user_id)
    return (await _build(db, [tour], user_id, locale))[0]


# --- creating, publishing, cancelling -----------------------------------------------------------


async def _massifs_of(db: Database, trail_id: uuid.UUID) -> list[uuid.UUID]:
    """The massifs (areas of kind `massif`) the trail runs through, for the massif filter."""
    area_ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": trail_id})
    if not area_ids:
        return []
    return await db[m.AREAS].distinct("_id", {"_id": {"$in": area_ids}, "kind": "massif"})


async def create(db: Database, user_id: uuid.UUID, body: TourCreate, locale: str) -> Tour:
    await _require_guide(db, user_id)
    if (body.trail_id is None) == (body.plan_id is None):
        raise _invalid("trail_id", "exactly_one_route")
    now = _now()
    point = body.meeting_point
    if not (
        LAT_RANGE[0] <= point.lat <= LAT_RANGE[1] and LON_RANGE[0] <= point.lon <= LON_RANGE[1]
    ):
        raise _invalid("meeting_point", "outside_romania")
    if body.start_at <= now:
        raise _invalid("start_at", "in_the_past")
    if body.start_at > now + MAX_AHEAD:
        raise _invalid("start_at", "too_far")
    if (
        body.trail_id is not None
        and await db[m.TRAILS].find_one({"_id": body.trail_id, "status": {"$ne": "hidden"}}, {"_id": 1})
        is None
    ):
        raise _not_found("Trail")
    if (
        body.plan_id is not None
        and await db[PLANS].find_one({"_id": body.plan_id, "user_id": user_id}, {"_id": 1}) is None
    ):
        # Someone else's plan is not revealed.
        raise _not_found("Plan")
    doc: Document = {
        "_id": uuid.uuid4(),
        "organizer_id": user_id,
        "title": body.title,
        "trail_id": body.trail_id,
        "plan_id": body.plan_id,
        "area_ids": await _massifs_of(db, body.trail_id) if body.trail_id else [],
        "start_at": body.start_at.replace(microsecond=body.start_at.microsecond // 1000 * 1000),
        "meeting_point": {"lon": point.lon, "lat": point.lat, "label": point.label},
        "difficulty": body.difficulty,
        "required_level": body.required_level,
        "language": body.language,
        "capacity": body.capacity,
        "participant_count": 0,
        "cost": body.cost.model_dump(),
        "included": body.included or None,
        "gear": body.gear or None,
        "description": body.description or None,
        "status": "published" if body.publish else "draft",
        "report_count": 0,
        "published_at": now if body.publish else None,
        "created_at": now,
        "updated_at": now,
    }
    await db[GROUP_TOURS].insert_one(doc)
    return (await _build(db, [doc], user_id, locale))[0]


async def _own(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    tour = await db[GROUP_TOURS].find_one({"_id": tour_id})
    if tour is None or tour["organizer_id"] != user_id:
        # Someone else's tour is not revealed.
        raise _not_found()
    return tour


async def publish(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    tour = await _own(db, tour_id, user_id)
    if tour["status"] == "hidden":
        raise AppError("conflict", 409, "This tour is hidden by moderation.")
    if tour["status"] == "cancelled":
        raise AppError("conflict", 409, "A cancelled tour cannot be published again.")
    await _require_guide(db, user_id)
    if tour["start_at"] <= _now():
        raise _invalid("start_at", "in_the_past")
    now = _now()
    updated = await db[GROUP_TOURS].find_one_and_update(
        {"_id": tour_id, "status": {"$in": ["draft", "published"]}},
        {"$set": {"status": "published", "published_at": tour.get("published_at") or now, "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    assert updated is not None
    return (await _build(db, [updated], user_id, locale))[0]


async def unpublish(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    """Back to a draft: only possible while nobody has asked for a seat (or all were declined)."""
    tour = await _own(db, tour_id, user_id)
    if tour["status"] == "hidden":
        raise AppError("conflict", 409, "This tour is hidden by moderation.")
    if tour["status"] != "published":
        return (await _build(db, [tour], user_id, locale))[0]
    if await db[GROUP_TOUR_PARTICIPANTS].find_one(
        {"tour_id": tour_id, "status": "pending"}, {"_id": 1}
    ):
        raise AppError("conflict", 409, "People already asked for a seat: cancel the tour instead.")
    updated = await db[GROUP_TOURS].find_one_and_update(
        {"_id": tour_id, "status": "published", "participant_count": 0},
        {"$set": {"status": "draft", "updated_at": _now()}},
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise AppError("conflict", 409, "People already asked for a seat: cancel the tour instead.")
    return (await _build(db, [updated], user_id, locale))[0]


async def cancel(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    tour = await _own(db, tour_id, user_id)
    if tour["status"] == "hidden":
        raise AppError("conflict", 409, "This tour is hidden by moderation.")
    updated = await db[GROUP_TOURS].find_one_and_update(
        {"_id": tour_id, "status": {"$in": ["draft", "published", "cancelled"]}},
        {"$set": {"status": "cancelled", "updated_at": _now()}},
        return_document=ReturnDocument.AFTER,
    )
    assert updated is not None
    return (await _build(db, [updated], user_id, locale))[0]


async def delete_tour_data(db: Database, tour_id: uuid.UUID) -> None:
    await db[GROUP_TOUR_MESSAGES].delete_many({"tour_id": tour_id})
    await db[GROUP_TOUR_PARTICIPANTS].delete_many({"tour_id": tour_id})
    await db[GROUP_TOUR_REPORTS].delete_many({"tour_id": tour_id})
    await db[GROUP_TOURS].delete_one({"_id": tour_id})


async def delete(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID) -> None:
    await _own(db, tour_id, user_id)
    await delete_tour_data(db, tour_id)


# --- asking for a seat --------------------------------------------------------------------------


async def join(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, body: JoinIn, locale: str
) -> Tour:
    """Asks for a seat with the level the person declares. No seat is taken yet: the guide
    confirms or declines. A tour with no free seat takes no new requests."""
    tour = await db[GROUP_TOURS].find_one({"_id": tour_id})
    if tour is None or tour["status"] != "published":
        raise _not_found()
    if tour["organizer_id"] == user_id:
        raise AppError("conflict", 409, "You organize this tour.")
    if tour["start_at"] <= _now():
        raise AppError("tour_started", 422, "This tour has already started.")
    if tour["participant_count"] >= tour["capacity"]:
        raise AppError("tour_full", 422, "There are no free seats left.")
    try:
        await db[GROUP_TOUR_PARTICIPANTS].insert_one(
            {
                "_id": uuid.uuid4(),
                "tour_id": tour_id,
                "user_id": user_id,
                "level": body.level,
                "status": "pending",
                "joined_at": _now(),
                "decided_at": None,
            }
        )
    except DuplicateKeyError as exc:
        raise AppError("already_joined", 409, "You already asked for a seat on this tour.") from exc
    return (await _build(db, [tour], user_id, locale))[0]


async def leave(db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, locale: str) -> Tour:
    """Withdraws the request or gives the seat back."""
    seat = await db[GROUP_TOUR_PARTICIPANTS].find_one_and_delete(
        {"tour_id": tour_id, "user_id": user_id}
    )
    if seat is None:
        raise AppError("not_a_participant", 403, "You did not ask for a seat on this tour.")
    if _confirmed(seat):
        tour = await db[GROUP_TOURS].find_one_and_update(
            {"_id": tour_id}, {"$inc": {"participant_count": -1}}, return_document=ReturnDocument.AFTER
        )
    else:
        tour = await db[GROUP_TOURS].find_one({"_id": tour_id})
    assert tour is not None
    return (await _build(db, [tour], user_id, locale))[0]


async def _decide_request(
    db: Database, organizer_id: uuid.UUID, tour_id: uuid.UUID, person_id: uuid.UUID, confirm: bool
) -> Document:
    tour = await _own(db, tour_id, organizer_id)
    if tour["status"] != "published":
        raise AppError("conflict", 409, "Only a published tour takes decisions on requests.")
    pending: Document = {"tour_id": tour_id, "user_id": person_id, "status": "pending"}
    if await db[GROUP_TOUR_PARTICIPANTS].find_one(pending, {"_id": 1}) is None:
        raise AppError("request_not_pending", 409, "This request was already answered or withdrawn.")
    if confirm:
        # The counter grows only while below the capacity, in one atomic update, so the last
        # seat cannot be confirmed twice.
        taken = await db[GROUP_TOURS].find_one_and_update(
            {"_id": tour_id, "$expr": {"$lt": ["$participant_count", "$capacity"]}},
            {"$inc": {"participant_count": 1}, "$set": {"updated_at": _now()}},
            return_document=ReturnDocument.AFTER,
        )
        if taken is None:
            raise AppError("tour_full", 422, "There are no free seats left.")
        tour = taken
    changed = await db[GROUP_TOUR_PARTICIPANTS].update_one(
        pending,
        {"$set": {"status": "confirmed" if confirm else "declined", "decided_at": _now()}},
    )
    if not changed.matched_count:
        if confirm:  # the person withdrew meanwhile: give the seat back
            await db[GROUP_TOURS].update_one({"_id": tour_id}, {"$inc": {"participant_count": -1}})
        raise AppError("request_not_pending", 409, "This request was already answered or withdrawn.")
    return tour


async def confirm_request(
    db: Database, organizer_id: uuid.UUID, tour_id: uuid.UUID, person_id: uuid.UUID, locale: str
) -> Tour:
    tour = await _decide_request(db, organizer_id, tour_id, person_id, True)
    return (await _build(db, [tour], organizer_id, locale))[0]


async def decline_request(
    db: Database, organizer_id: uuid.UUID, tour_id: uuid.UUID, person_id: uuid.UUID, locale: str
) -> Tour:
    tour = await _decide_request(db, organizer_id, tour_id, person_id, False)
    return (await _build(db, [tour], organizer_id, locale))[0]


# --- chat ---------------------------------------------------------------------------------------


async def _chat_tour(db: Database, tour_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    """The chat is for the organizer and the participants only."""
    tour = await db[GROUP_TOURS].find_one({"_id": tour_id})
    if tour is None or tour["status"] == "hidden" and tour["organizer_id"] != user_id:
        raise _not_found()
    if tour["organizer_id"] != user_id and not await _is_participant(db, tour_id, user_id):
        raise AppError("not_a_participant", 403, "Only the people on this tour can use its chat.")
    return tour


async def _messages(db: Database, rows: list[Document], user_id: uuid.UUID) -> list[Message]:
    names = await _names(db, {r["user_id"] for r in rows})
    return [
        Message(
            id=r["_id"],
            author=Person(id=r["user_id"], display_name=names.get(r["user_id"], "")),
            text=r["text"],
            created_at=r["created_at"],
            mine=r["user_id"] == user_id,
        )
        for r in rows
    ]


async def list_messages(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, page: PageParams
) -> MessagePage:
    """Newest first; hidden messages are not listed."""
    await _chat_tour(db, tour_id, user_id)
    query: Document = {"tour_id": tour_id, "status": "visible"}
    if page.cursor:
        try:
            before = datetime.fromisoformat(str(page.cursor.k))
            last_id = uuid.UUID(page.cursor.id)
        except ValueError as exc:
            raise _invalid("cursor", "invalid") from exc
        query = {
            "$and": [
                query,
                {"$or": [{"created_at": {"$lt": before}}, {"created_at": before, "_id": {"$lt": last_id}}]},
            ]
        }
    rows = (
        await db[GROUP_TOUR_MESSAGES]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
        .to_list(None)
    )
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = (
        encode_cursor(rows[-1]["created_at"].isoformat(), rows[-1]["_id"]) if has_more else None
    )
    return MessagePage(items=await _messages(db, rows, user_id), next_cursor=next_cursor)


async def post_message(
    db: Database, user_id: uuid.UUID, tour_id: uuid.UUID, body: MessageIn
) -> Message:
    tour = await _chat_tour(db, tour_id, user_id)
    if tour["status"] in ("cancelled", "hidden"):
        raise AppError("chat_closed", 422, "The chat of this tour is closed.")
    doc: Document = {
        "_id": uuid.uuid4(),
        "tour_id": tour_id,
        "user_id": user_id,
        "text": body.text,
        "status": "visible",
        "report_count": 0,
        "created_at": _now(),
    }
    await db[GROUP_TOUR_MESSAGES].insert_one(doc)
    return (await _messages(db, [doc], user_id))[0]


# --- reports and moderation ---------------------------------------------------------------------


async def report(
    db: Database,
    user_id: uuid.UUID,
    tour_id: uuid.UUID,
    body: ReportIn,
    message_id: uuid.UUID | None = None,
) -> None:
    """A signed-in user reports a tour they can see, or a message of a tour they are on. The same
    person reports a target once; at 3 different people the target is hidden for review."""
    if message_id is None:
        await _load(db, tour_id, user_id)
        target_type, target_id, collection = "tour", tour_id, GROUP_TOURS
    else:
        await _chat_tour(db, tour_id, user_id)
        message = await db[GROUP_TOUR_MESSAGES].find_one({"_id": message_id, "tour_id": tour_id})
        if message is None or message["status"] != "visible":
            raise _not_found("Message")
        target_type, target_id, collection = "message", message_id, GROUP_TOUR_MESSAGES
    try:
        await db[GROUP_TOUR_REPORTS].insert_one(
            {
                "_id": uuid.uuid4(),
                "target_type": target_type,
                "target_id": target_id,
                "tour_id": tour_id,
                "user_id": user_id,
                "reason": body.reason,
                "text": body.text or None,
                "created_at": _now(),
            }
        )
    except DuplicateKeyError as exc:
        raise AppError("already_reported", 409, "You already reported this.") from exc
    updated = await db[collection].find_one_and_update(
        {"_id": target_id}, {"$inc": {"report_count": 1}}, return_document=ReturnDocument.AFTER
    )
    if updated is not None and updated["report_count"] >= AUTO_HIDE_AT:
        hidden = {"status": "hidden"}
        await db[collection].update_one(
            {"_id": target_id, "status": {"$in": ["published", "visible"]}}, {"$set": hidden}
        )


async def list_reports(db: Database) -> ReportPage:
    """The newest report of each reported target, for moderators (at most 100)."""
    rows = await db[GROUP_TOUR_REPORTS].find().sort([("created_at", -1)]).limit(500).to_list(None)
    seen: dict[tuple[str, uuid.UUID], Document] = {}
    counts: dict[tuple[str, uuid.UUID], int] = {}
    for r in rows:
        key = (r["target_type"], r["target_id"])
        counts[key] = counts.get(key, 0) + 1
        seen.setdefault(key, r)
    items: list[ReportItem] = []
    for key, r in list(seen.items())[:100]:
        collection = GROUP_TOURS if key[0] == "tour" else GROUP_TOUR_MESSAGES
        target = await db[collection].find_one({"_id": key[1]})
        if target is None:
            continue
        preview = target["title"] if key[0] == "tour" else target["text"]
        items.append(
            ReportItem(
                id=r["_id"],
                target_type=r["target_type"],
                target_id=r["target_id"],
                tour_id=r["tour_id"],
                reason=r["reason"],
                text=r.get("text"),
                preview=str(preview)[:200],
                target_status=target["status"],
                reports=counts[key],
                created_at=r["created_at"],
            )
        )
    return ReportPage(items=items)


async def decide(db: Database, body: DecisionIn) -> None:
    """A moderator restores, hides or deletes a reported tour or message."""
    if body.target_type == "tour":
        if body.action == "delete":
            await delete_tour_data(db, body.target_id)
            return
        status = "published" if body.action == "restore" else "hidden"
        result = await db[GROUP_TOURS].update_one(
            {"_id": body.target_id}, {"$set": {"status": status, "updated_at": _now()}}
        )
    else:
        if body.action == "delete":
            result = await db[GROUP_TOUR_MESSAGES].delete_one({"_id": body.target_id})
            if not result.deleted_count:
                raise _not_found("Message")
            await db[GROUP_TOUR_REPORTS].delete_many(
                {"target_type": "message", "target_id": body.target_id}
            )
            return
        status = "visible" if body.action == "restore" else "hidden"
        result = await db[GROUP_TOUR_MESSAGES].update_one(
            {"_id": body.target_id}, {"$set": {"status": status}}
        )
    if not result.matched_count:
        raise _not_found()
    if body.action == "restore":
        # The reports are answered: a restored target starts counting again from zero.
        collection = GROUP_TOURS if body.target_type == "tour" else GROUP_TOUR_MESSAGES
        await db[collection].update_one({"_id": body.target_id}, {"$set": {"report_count": 0}})
        await db[GROUP_TOUR_REPORTS].delete_many(
            {"target_type": body.target_type, "target_id": body.target_id}
        )
