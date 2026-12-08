"""Alert rules: validation, who may edit what, activity, and which alerts apply to a trail."""

import math
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import Depends
from pymongo.errors import OperationFailure, WriteError
from pyproj import Transformer
from shapely.geometry import box, mapping, shape
from shapely.ops import transform, unary_union

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.alerts.schema import ALERTS
from montaro_api.modules.alerts.schemas import AlertIn, AlertOut, AlertPatch, RecurrenceIn

# Romania and its surroundings: [west, south, east, north].
COVERAGE = (19.5, 43.3, 30.5, 48.6)
NEAR_TRAIL_M = 200
SEVERITY_RANK = {"critical": 0, "warning": 1, "info": 2}
GEOMETRY_TYPES = {"Point", "LineString", "Polygon", "MultiPoint", "MultiLineString", "MultiPolygon"}
LIST_LIMIT = 500

# Stereo 70 (EPSG:3844) is metric over all of Romania.
_to_metric = Transformer.from_crs(4326, 3844, always_xy=True).transform


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


BUCHAREST = ZoneInfo("Europe/Bucharest")
_RECURRENCE_RE = re.compile(r"^(\d{2})-(\d{2})$")


def month_day(now: datetime) -> str:
    """Today's `MM-DD` in Romania, the day a yearly window is compared with."""
    return aware(now).astimezone(BUCHAREST).strftime("%m-%d")


def in_window(start: str, end: str, today: str) -> bool:
    """`MM-DD` strings sort like dates; a window with start > end crosses New Year."""
    if start <= end:
        return start <= today <= end
    return today >= start or today <= end


def active_filter(now: datetime) -> dict[str, Any]:
    today = month_day(now)
    start, end = "$recurrence.from", "$recurrence.until"
    return {
        "valid_from": {"$lte": now},
        "expired_at": None,
        "$or": [{"valid_until": None}, {"valid_until": {"$gt": now}}],
        # The same rule as `in_window`, evaluated by MongoDB; no recurrence means always in window.
        "$expr": {
            "$or": [
                {"$eq": [{"$ifNull": ["$recurrence", None]}, None]},
                {
                    "$cond": [
                        {"$lte": [start, end]},
                        {"$and": [{"$lte": [start, today]}, {"$lte": [today, end]}]},
                        {"$or": [{"$gte": [today, start]}, {"$lte": [today, end]}]},
                    ]
                },
            ]
        },
    }


def is_active(doc: Document, now: datetime) -> bool:
    """Whether the alert applies today: not expired, inside its validity and its yearly window."""
    if doc.get("expired_at") is not None or aware(doc["valid_from"]) > now:
        return False
    if doc["valid_until"] is not None and aware(doc["valid_until"]) <= now:
        return False
    recurrence = doc.get("recurrence")
    return recurrence is None or in_window(recurrence["from"], recurrence["until"], month_day(now))


def validate_recurrence(value: RecurrenceIn | None) -> dict[str, str] | None:
    """The stored recurrence, or `invalid_recurrence` for a date that does not exist."""
    if value is None:
        return None
    error = AppError(
        "invalid_recurrence",
        422,
        'recurrence must be {"type": "yearly", "from": "MM-DD", "until": "MM-DD"}.',
    )
    if value.type != "yearly":
        raise error
    for text in (value.from_, value.until):
        match = _RECURRENCE_RE.match(text)
        if match is None:
            raise error
        try:
            date(
                2000, int(match.group(1)), int(match.group(2))
            )  # 2000 is a leap year: 02-29 exists
        except ValueError as exc:
            raise error from exc
    return {"type": "yearly", "from": value.from_, "until": value.until}


def public(doc: Document, now: datetime | None = None) -> AlertOut:
    return AlertOut(
        id=doc["_id"],
        type=doc["type"],
        severity=doc["severity"],
        title=doc["title"],
        body=doc["body"],
        source=doc["source"],
        published_at=doc["published_at"],
        valid_from=doc["valid_from"],
        valid_until=doc["valid_until"],
        geometry=doc["geometry"],
        trail_ids=doc["trail_ids"],
        area_ids=doc["area_ids"],
        recurrence=doc.get("recurrence"),
        active_now=is_active(doc, now or m.now()),
        updated_at=doc["updated_at"],
    )


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    """The alert as plain JSON-like data for `audit_log` (before and after states)."""
    if doc is None:
        return None
    data = public(doc).model_dump(mode="json")
    data["expired_at"] = doc["expired_at"].isoformat() if doc["expired_at"] else None
    return data


# --- validation ------------------------------------------------------------------------------


def parse_geometry(value: dict[str, Any]) -> Any:
    """A valid, non-empty shapely geometry inside the coverage box, or an `AppError`."""
    try:
        if value.get("type") not in GEOMETRY_TYPES:
            raise ValueError("unsupported type")
        geometry = shape(value)
        if geometry.is_empty or not geometry.is_valid:
            raise ValueError("invalid")
        west, south, east, north = geometry.bounds
        if not all(math.isfinite(x) for x in (west, south, east, north)):
            raise ValueError("not finite")
    except Exception as exc:
        raise AppError("invalid_geometry", 422, "The alert geometry is not valid GeoJSON.") from exc
    if abs(west) > 180 or abs(east) > 180 or abs(south) > 90 or abs(north) > 90:
        raise AppError("invalid_geometry", 422, "The alert geometry is not valid GeoJSON.")
    c_west, c_south, c_east, c_north = COVERAGE
    if west < c_west or east > c_east or south < c_south or north > c_north:
        raise AppError("outside_coverage", 422, "The alert geometry is outside the covered area.")
    return geometry


def validate_fields(doc: Document) -> None:
    source = doc.get("source") or {}
    name, url = (source.get("name") or "").strip(), (source.get("url") or "").strip()
    if not name or not url.startswith("https://") or len(url) <= len("https://"):
        raise AppError(
            "source_required", 422, "An official source (name and https URL) is required."
        )
    if doc["published_at"] > m.now():
        raise AppError("invalid_published_at", 422, "published_at cannot be in the future.")
    if doc["valid_until"] is not None and doc["valid_until"] <= doc["valid_from"]:
        raise AppError("invalid_validity", 422, "valid_until must be after valid_from.")


async def check_references(
    db: Database, trail_ids: list[uuid.UUID], area_ids: list[uuid.UUID]
) -> None:
    for collection, ids, code in (
        (m.TRAILS, trail_ids, "unknown_trail"),
        (m.AREAS, area_ids, "unknown_area"),
    ):
        unique = set(ids)
        if unique and await db[collection].count_documents({"_id": {"$in": list(unique)}}) != len(
            unique
        ):
            raise AppError(code, 422, f"Some referenced ids do not exist ({code}).")


def _texts(value: Any) -> dict[str, Any]:
    return {"ro": value.ro, "en": value.en}


def _build(payload: AlertIn | AlertPatch, base: Document | None) -> Document:
    """The alert document after applying `payload` on `base` (None when creating)."""
    doc: Document = dict(base or {})
    for field in payload.model_fields_set:
        value = getattr(payload, field)
        if field in ("title", "body") and value is not None:
            doc[field] = _texts(value)
        elif field == "source":
            doc[field] = value.model_dump() if value is not None else None
        elif field in ("published_at", "valid_from", "valid_until") and value is not None:
            doc[field] = aware(value)
        elif field == "valid_until":
            doc[field] = None
        elif field == "recurrence":
            doc[field] = validate_recurrence(value)
        elif value is not None:
            doc[field] = value
    return doc


# --- who may edit ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Editor:
    user: CurrentUser
    # None: editor or admin, unrestricted. Otherwise the areas a park admin looks after.
    area_ids: list[uuid.UUID] | None


async def get_editor(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[Database, Depends(get_db)],
) -> Editor:
    roles = [doc async for doc in db[m.USER_ROLES].find({"user_id": user.id})]
    if any(r["role"] in ("editor", "admin") and r.get("scope_type") is None for r in roles):
        return Editor(user, None)
    areas = [
        r["scope_id"]
        for r in roles
        if r["role"] == "park_admin" and r.get("scope_type") == "area" and r.get("scope_id")
    ]
    if areas:
        return Editor(user, areas)
    raise AppError("forbidden", 403, "You do not have permission for this action.")


async def ensure_in_scope(db: Database, editor: Editor, geometry: Any) -> None:
    """Park admins may only touch alerts whose geometry lies inside their areas."""
    if editor.area_ids is None:
        return
    docs = [d async for d in db[m.AREAS].find({"_id": {"$in": editor.area_ids}}, {"geom": 1})]
    if not docs or not unary_union([shape(d["geom"]) for d in docs]).covers(geometry):
        raise AppError("forbidden", 403, "The alert is outside your area.")


# --- writes ----------------------------------------------------------------------------------


async def _save(db: Database, doc: Document, *, insert: bool) -> None:
    try:
        if insert:
            await db[ALERTS].insert_one(doc)
        else:
            await db[ALERTS].replace_one({"_id": doc["_id"]}, doc)
    except (WriteError, OperationFailure) as exc:
        # The 2dsphere index rejects shapes MongoDB cannot represent on the sphere.
        raise AppError("invalid_geometry", 422, "The alert geometry is not valid GeoJSON.") from exc


async def create_alert(db: Database, editor: Editor, payload: AlertIn) -> tuple[Document, None]:
    doc = _build(payload, None)
    validate_fields(doc)
    geometry = parse_geometry(doc["geometry"])
    await check_references(db, doc["trail_ids"], doc["area_ids"])
    await ensure_in_scope(db, editor, geometry)
    stamp = m.now()
    doc.update(
        {
            "_id": uuid.uuid4(),
            "expired_at": None,
            "created_by": editor.user.id,
            "created_at": stamp,
            "updated_at": stamp,
            "valid_until": doc.get("valid_until"),
            "recurrence": doc.get("recurrence"),
        }
    )
    doc["geometry"] = mapping(geometry)
    await _save(db, doc, insert=True)
    return doc, None


async def get_alert(db: Database, alert_id: uuid.UUID) -> Document:
    doc = await db[ALERTS].find_one({"_id": alert_id})
    if doc is None:
        raise AppError("not_found", 404, "Alert not found.")
    return doc


async def update_alert(
    db: Database, editor: Editor, alert_id: uuid.UUID, payload: AlertPatch
) -> tuple[Document, Document]:
    before = await get_alert(db, alert_id)
    await ensure_in_scope(db, editor, shape(before["geometry"]))
    doc = _build(payload, before)
    validate_fields(doc)
    geometry = parse_geometry(doc["geometry"])
    await check_references(db, doc["trail_ids"], doc["area_ids"])
    await ensure_in_scope(db, editor, geometry)
    doc["geometry"] = mapping(geometry)
    doc["updated_at"] = m.now()
    await _save(db, doc, insert=False)
    return doc, before


async def expire_alert(
    db: Database, editor: Editor, alert_id: uuid.UUID
) -> tuple[Document, Document]:
    before = await get_alert(db, alert_id)
    await ensure_in_scope(db, editor, shape(before["geometry"]))
    if before["expired_at"] is not None:
        return before, before
    stamp = m.now()
    after = {**before, "expired_at": stamp, "updated_at": stamp}
    await db[ALERTS].update_one(
        {"_id": alert_id}, {"$set": {"expired_at": stamp, "updated_at": stamp}}
    )
    return after, before


# --- reads -----------------------------------------------------------------------------------


def parse_bbox(value: str) -> tuple[float, float, float, float]:
    try:
        west, south, east, north = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.") from exc
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.")
    return west, south, east, north


def _polygon(west: float, south: float, east: float, north: float) -> dict[str, Any]:
    return mapping(box(west, south, east, north))


def sort_alerts(docs: list[Document]) -> list[Document]:
    docs.sort(key=lambda d: d["published_at"], reverse=True)
    docs.sort(key=lambda d: SEVERITY_RANK[d["severity"]])
    return docs


async def list_alerts(
    db: Database, *, bbox: str | None, trail_slug: str | None, include_expired: bool
) -> list[Document]:
    query: Document = {} if include_expired else active_filter(m.now())
    near: Any = None
    trail_id: uuid.UUID | None = None
    if trail_slug is not None:
        trail = await db[m.TRAILS].find_one({"slug": trail_slug, "status": "active"})
        if trail is None:
            raise AppError("not_found", 404, "Trail not found.")
        trail_id = trail["_id"]
        line = shape(trail["geom"])
        west, south, east, north = line.bounds
        pad = 0.01  # about 1 km: a coarse prefilter, the exact 200 m test is below
        near = transform(_to_metric, line).buffer(NEAR_TRAIL_M)
        query["$or"] = [
            {"trail_ids": trail_id},
            {
                "geometry": {
                    "$geoIntersects": {
                        "$geometry": _polygon(west - pad, south - pad, east + pad, north + pad)
                    }
                }
            },
        ]
    elif bbox is not None:
        query["geometry"] = {"$geoIntersects": {"$geometry": _polygon(*parse_bbox(bbox))}}
    docs = [doc async for doc in db[ALERTS].find(query).limit(LIST_LIMIT * 4)]
    if near is not None:
        docs = [
            d
            for d in docs
            if trail_id in d["trail_ids"]
            or transform(_to_metric, shape(d["geometry"])).intersects(near)
        ]
    return sort_alerts(docs)[:LIST_LIMIT]
