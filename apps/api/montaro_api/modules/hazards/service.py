"""Community hazard reports: always shown as unverified, with the date of the observation.

A report expires `bear` 7 days, `sheepdog` 30 days and the rest 14 days after `observed_at`.
Three confirmations from different users extend the expiry once, by half of the original
duration. Reports are never turned into official alerts.
"""

import math
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError
from pyproj import Transformer
from shapely.geometry import box, mapping, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.hazards.schema import HAZARD_CONFIRMATIONS, HAZARDS
from montaro_api.modules.hazards.schemas import HazardIn, HazardOut

COVERAGE = (19.5, 43.3, 30.5, 48.6)  # west, south, east, north
DURATIONS = {
    "bear": timedelta(days=7),
    "sheepdog": timedelta(days=30),
    "infrastructure": timedelta(days=14),
    "rockfall": timedelta(days=14),
    "fallen_tree": timedelta(days=14),
    "flooding": timedelta(days=14),
    "other": timedelta(days=14),
}
MAX_AGE = timedelta(days=7)
DAILY_LIMIT = 5
CONFIRMATIONS_TO_EXTEND = 3
NEAR_TRAIL_M = 200
LIST_LIMIT = 500

_to_metric = Transformer.from_crs(4326, 3844, always_xy=True).transform


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def active_filter(now: datetime) -> dict[str, Any]:
    return {"status": "visible", "expires_at": {"$gt": now}}


def validate_point(value: dict[str, Any]) -> dict[str, Any]:
    try:
        geometry = shape(value)
        if value.get("type") != "Point" or geometry.is_empty or not geometry.is_valid:
            raise ValueError
        lon, lat = geometry.coords[0]
        if not (math.isfinite(lon) and math.isfinite(lat) and abs(lon) <= 180 and abs(lat) <= 90):
            raise ValueError
    except Exception as exc:
        raise AppError("invalid_geometry", 422, "The geometry must be a valid Point.") from exc
    west, south, east, north = COVERAGE
    if not (west <= lon <= east and south <= lat <= north):
        raise AppError("outside_coverage", 422, "The report is outside the covered area.")
    return {"type": "Point", "coordinates": [lon, lat]}


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def create_hazard(db: Database, user: Document, payload: HazardIn) -> Document:
    now = m.now()
    # MongoDB stores milliseconds; truncating here keeps the response equal to what is stored.
    observed = aware(payload.observed_at)
    observed = observed.replace(microsecond=observed.microsecond // 1000 * 1000)
    if observed > now or observed < now - MAX_AGE:
        raise AppError(
            "invalid_observed_at", 422, "observed_at must be in the past 7 days, not in the future."
        )
    text = payload.text.strip()
    if not text:
        raise AppError("validation_error", 422, "The text cannot be empty.")
    geometry = validate_point(payload.geometry)
    recent = await db[HAZARDS].count_documents(
        {"author_id": user["_id"], "created_at": {"$gt": now - timedelta(days=1)}}
    )
    if recent >= DAILY_LIMIT:
        raise AppError(
            "rate_limited", 429, "At most 5 reports per day.", headers={"Retry-After": "3600"}
        )
    doc: Document = {
        "_id": uuid.uuid4(),
        "type": payload.type,
        "geometry": geometry,
        "observed_at": observed,
        "expires_at": observed + DURATIONS[payload.type],
        "text": text,
        "author_id": user["_id"],
        "photo_ids": list(payload.photo_ids),
        "status": "visible",
        "extended": False,
        "created_at": now,
    }
    await db[HAZARDS].insert_one(doc)
    return doc


async def confirm_hazard(db: Database, user_id: uuid.UUID, hazard_id: uuid.UUID) -> Document:
    now = m.now()
    hazard = await db[HAZARDS].find_one({"_id": hazard_id, **active_filter(now)})
    if hazard is None:
        raise AppError("not_found", 404, "Report not found.")
    if hazard["author_id"] == user_id:
        raise AppError("own_hazard", 422, "You cannot confirm your own report.")
    try:
        await db[HAZARD_CONFIRMATIONS].insert_one(
            {"_id": uuid.uuid4(), "hazard_id": hazard_id, "user_id": user_id, "created_at": now}
        )
    except DuplicateKeyError as exc:
        raise AppError("already_confirmed", 409, "You already confirmed this report.") from exc
    count = await db[HAZARD_CONFIRMATIONS].count_documents({"hazard_id": hazard_id})
    if count >= CONFIRMATIONS_TO_EXTEND and not hazard["extended"]:
        half = DURATIONS[hazard["type"]] / 2
        # The filter makes the extension happen once, even with concurrent confirmations.
        result = await db[HAZARDS].find_one_and_update(
            {"_id": hazard_id, "extended": False},
            {"$set": {"extended": True, "expires_at": hazard["expires_at"] + half}},
            return_document=True,
        )
        hazard = result or hazard
    return hazard


async def to_out(db: Database, docs: list[Document]) -> list[HazardOut]:
    if not docs:
        return []
    ids = [d["_id"] for d in docs]
    counts: dict[uuid.UUID, int] = {}
    cursor = await db[HAZARD_CONFIRMATIONS].aggregate(
        [
            {"$match": {"hazard_id": {"$in": ids}}},
            {"$group": {"_id": "$hazard_id", "n": {"$sum": 1}}},
        ]
    )
    async for row in cursor:
        counts[row["_id"]] = row["n"]
    authors = {
        u["_id"]: u["display_name"]
        async for u in db[m.USERS].find({"_id": {"$in": [d["author_id"] for d in docs]}})
    }
    return [
        HazardOut(
            id=d["_id"],
            type=d["type"],
            geometry=d["geometry"],
            observed_at=d["observed_at"],
            expires_at=d["expires_at"],
            text=d["text"],
            author={"id": d["author_id"], "display_name": authors.get(d["author_id"], "")},  # type: ignore[arg-type]
            confirmations=counts.get(d["_id"], 0),
            status=d["status"],
        )
        for d in docs
    ]


def parse_bbox(value: str) -> tuple[float, float, float, float]:
    try:
        west, south, east, north = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.") from exc
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.")
    return west, south, east, north


async def list_hazards(db: Database, *, bbox: str | None, trail_slug: str | None) -> list[Document]:
    query: Document = active_filter(m.now())
    near: Any = None
    if trail_slug is not None:
        trail = await db[m.TRAILS].find_one({"slug": trail_slug, "status": "active"})
        if trail is None:
            raise AppError("not_found", 404, "Trail not found.")
        line = shape(trail["geom"])
        west, south, east, north = line.bounds
        pad = 0.01  # about 1 km: a coarse prefilter before the exact 200 m test
        near = transform(_to_metric, line).buffer(NEAR_TRAIL_M)
        query["geometry"] = {
            "$geoIntersects": {
                "$geometry": mapping(box(west - pad, south - pad, east + pad, north + pad))
            }
        }
    elif bbox is not None:
        query["geometry"] = {"$geoIntersects": {"$geometry": mapping(box(*parse_bbox(bbox)))}}
    docs = [d async for d in db[HAZARDS].find(query).sort("observed_at", -1).limit(LIST_LIMIT * 4)]
    if near is not None:
        docs = [d for d in docs if transform(_to_metric, shape(d["geometry"])).intersects(near)]
    return docs[:LIST_LIMIT]
