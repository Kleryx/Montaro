"""Create, list and handle marking reports.

A report says that a trail marking is missing, damaged, confusing or painted over at one place.
Montaro does not fix markings: editors forward the open reports to the people who maintain the
trails. The author is stored, to enforce the daily limit and for the account export and delete,
but it never appears in a response or in the editors' export.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from shapely.geometry import box, mapping, shape
from shapely.ops import unary_union

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.alerts.service import Editor
from montaro_api.modules.hazards.service import parse_bbox, validate_point
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS
from montaro_api.modules.marking_reports.schemas import (
    AdminMarkingReport,
    MarkingReportIn,
    PublicMarkingReport,
    StatusPatch,
)
from montaro_api.modules.photos.schema import PHOTOS

ROMANIA = ZoneInfo("Europe/Bucharest")
DAILY_LIMIT = 10
RATE_WINDOW = timedelta(days=1)
MAX_AGE_DAYS = 365
LIST_LIMIT = 500
EXPORT_LIMIT = 10_000
STATUSES = ("open", "forwarded", "fixed", "rejected")


def today() -> date:
    return m.now().astimezone(ROMANIA).date()


def _stored(day: date) -> datetime:
    return datetime.combine(day, time(), tzinfo=UTC)


def _field_error(field: str, issue: str, message: str) -> AppError:
    return AppError(
        "validation_error", 422, message, {"fields": [{"field": field, "issue": issue}]}
    )


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


# --- create ----------------------------------------------------------------------------------


def _validate(payload: MarkingReportIn) -> tuple[dict[str, Any], str | None]:
    current = today()
    if payload.observed_on > current:
        raise _field_error("observed_on", "in_future", "observed_on cannot be in the future.")
    if payload.observed_on < current - timedelta(days=MAX_AGE_DAYS):
        raise _field_error("observed_on", "too_old", "observed_on must be within the last year.")
    text = (payload.text or "").strip() or None
    return validate_point(payload.geometry), text


async def _check_rate(db: Database, user_id: uuid.UUID, now: datetime) -> None:
    window = {"user_id": user_id, "created_at": {"$gt": now - RATE_WINDOW}}
    if await db[MARKING_REPORTS].count_documents(window) < DAILY_LIMIT:
        return
    oldest = await db[MARKING_REPORTS].find_one(window, sort=[("created_at", 1)])
    created = oldest["created_at"] if oldest else now
    retry = max(1, int((created + RATE_WINDOW - now).total_seconds()))
    raise AppError(
        "rate_limited", 429, "At most 10 reports per day.",
        {"retry_after_s": retry}, headers={"Retry-After": str(retry)},
    )  # fmt: skip


async def create_report(db: Database, user: Document, payload: MarkingReportIn) -> Document:
    geometry, text = _validate(payload)
    if payload.trail_id is not None:
        trail = await db[m.TRAILS].find_one({"_id": payload.trail_id}, {"status": 1})
        if trail is None or trail.get("status") in ("hidden", "retired"):
            raise AppError("not_found", 404, "Trail not found.")
    now = m.now()
    # MongoDB stores milliseconds; truncating keeps the response equal to what is stored.
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)
    await _check_rate(db, user["_id"], now)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": payload.trail_id,
        "user_id": user["_id"],
        "geometry": geometry,
        "kind": payload.kind,
        "text": text,
        "observed_on": _stored(payload.observed_on),
        "status": "open",
        "note": None,
        "hidden": False,
        "created_at": now,
        "updated_at": now,
    }
    await db[MARKING_REPORTS].insert_one(doc)
    return doc


# --- output ----------------------------------------------------------------------------------


async def photo_counts(db: Database, ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Visible photos whose target is each report."""
    if not ids:
        return {}
    cursor = await db[PHOTOS].aggregate(
        [
            {
                "$match": {
                    "target_type": "marking_report",
                    "target_id": {"$in": ids},
                    "status": "visible",
                }
            },
            {"$group": {"_id": "$target_id", "n": {"$sum": 1}}},
        ]
    )
    return {row["_id"]: row["n"] async for row in cursor}


def public_fields(doc: Document, counts: dict[uuid.UUID, int]) -> dict[str, Any]:
    return {
        "id": doc["_id"],
        "trail_id": doc["trail_id"],
        "geometry": doc["geometry"],
        "kind": doc["kind"],
        "text": doc["text"],
        "observed_on": doc["observed_on"].date(),
        "photos_count": counts.get(doc["_id"], 0),
        "created_at": doc["created_at"],
    }


async def to_public(db: Database, docs: list[Document]) -> list[PublicMarkingReport]:
    counts = await photo_counts(db, [d["_id"] for d in docs])
    return [PublicMarkingReport(**public_fields(d, counts)) for d in docs]


async def trail_names(db: Database, docs: list[Document]) -> dict[uuid.UUID, str]:
    ids = list({d["trail_id"] for d in docs if d["trail_id"] is not None})
    if not ids:
        return {}
    return {
        t["_id"]: t["name"]
        async for t in db[m.TRAILS].find({"_id": {"$in": ids}}, {"name": 1})
        if t.get("name")
    }


async def to_admin(db: Database, docs: list[Document]) -> list[AdminMarkingReport]:
    counts = await photo_counts(db, [d["_id"] for d in docs])
    names = await trail_names(db, docs)
    return [
        AdminMarkingReport(
            **public_fields(d, counts),
            status=d["status"],
            note=d["note"],
            trail_name=names.get(d["trail_id"]) if d["trail_id"] else None,
            updated_at=d["updated_at"],
        )
        for d in docs
    ]


# --- public list -----------------------------------------------------------------------------


async def list_open(db: Database, bbox: str | None) -> list[Document]:
    """Open, not hidden reports, newest first; inside `bbox` when it is given."""
    query: Document = {"status": "open", "hidden": False}
    if bbox is not None:
        west, south, east, north = parse_bbox(bbox)
        query["geometry"] = {
            "$geoIntersects": {"$geometry": mapping(box(west, south, east, north))}
        }
    return [
        d
        async for d in db[MARKING_REPORTS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(LIST_LIMIT)
    ]


# --- editors ---------------------------------------------------------------------------------


async def _area_geometries(db: Database, area_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    return [
        a["geom"]
        async for a in db[m.AREAS].find({"_id": {"$in": area_ids}, "status": "active"}, {"geom": 1})
    ]


async def admin_query(
    db: Database, editor: Editor, status: str | None, area_id: uuid.UUID | None
) -> Document:
    """Filter of the editors' list and export. A park admin only ever sees their own areas."""
    if status is not None and status not in STATUSES:
        raise _field_error("status", "invalid", "status is not valid.")
    query: Document = {"hidden": False}
    if status is not None:
        query["status"] = status
    scope: list[uuid.UUID] | None = editor.area_ids
    if area_id is not None:
        if scope is not None and area_id not in scope:
            raise AppError("forbidden", 403, "The area is not one of yours.")
        scope = [area_id]
    if scope is not None:
        geometries = await _area_geometries(db, scope)
        if area_id is not None and not geometries:
            raise AppError("not_found", 404, "Area not found.")
        if not geometries:
            query["_id"] = {"$in": []}
        else:
            query["$or"] = [{"geometry": {"$geoWithin": {"$geometry": g}}} for g in geometries]
    return query


async def list_for_editor(
    db: Database,
    editor: Editor,
    status: str | None,
    area_id: uuid.UUID | None,
    limit: int = LIST_LIMIT,
) -> list[Document]:
    query = await admin_query(db, editor, status, area_id)
    return [
        d
        async for d in db[MARKING_REPORTS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(limit)
    ]


async def _ensure_in_scope(db: Database, editor: Editor, doc: Document) -> None:
    if editor.area_ids is None:
        return
    geometries = await _area_geometries(db, editor.area_ids)
    if not geometries or not unary_union([shape(g) for g in geometries]).covers(
        shape(doc["geometry"])
    ):
        raise AppError("forbidden", 403, "The report is outside your area.")


def audit_view(doc: Document) -> dict[str, Any]:
    return {"status": doc["status"], "note": doc["note"]}


async def update_status(
    db: Database, editor: Editor, report_id: uuid.UUID, payload: StatusPatch
) -> tuple[Document, Document]:
    """Sets the status (and, when sent, the note); returns the new and the previous document."""
    before = await db[MARKING_REPORTS].find_one({"_id": report_id, "hidden": False})
    if before is None:
        raise AppError("not_found", 404, "Report not found.")
    await _ensure_in_scope(db, editor, before)
    changes: Document = {"status": payload.status}
    if "note" in payload.model_fields_set:
        changes["note"] = (payload.note or "").strip() or None
    stamp = m.now()
    stamp = stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)
    changes["updated_at"] = stamp
    await db[MARKING_REPORTS].update_one({"_id": report_id}, {"$set": changes})
    return {**before, **changes}, before
