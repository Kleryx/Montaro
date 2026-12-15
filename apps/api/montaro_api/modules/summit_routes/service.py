"""Reading and reviewing the proposed ascents (`summit_routes`)."""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.alerts.service import Editor
from montaro_api.modules.summit_routes.schema import SUMMIT_ROUTES
from montaro_api.modules.summit_routes.schemas import ReviewIn, SummitRoute, SummitRouteSummary
from montaro_api.modules.trails.service import PLACE_KIND_WORDS, _loose_pattern

LIST_LIMIT = 300


def ensure_editor(editor: Editor) -> None:
    """Only editors and admins review ascents; a park admin's scope is one area, not a peak."""
    if editor.area_ids is not None:
        raise AppError("forbidden", 403, "Only editors review summit ascents.")


def _summary_fields(doc: Document) -> dict[str, Any]:
    return {
        "id": doc["_id"],
        "peak_id": doc["peak_id"],
        "peak_name": doc.get("peak_name"),
        "peak_ele_m": doc.get("peak_ele_m"),
        "start": doc["start"],
        "length_m": doc["length_m"],
        "ascent_m": doc.get("ascent_m"),
        "descent_m": doc.get("descent_m"),
        "duration_s": doc.get("duration_s"),
        "duration_down_s": doc.get("duration_down_s"),
        "max_sac": doc.get("max_sac"),
        "legs": doc.get("legs", []),
        "status": doc["status"],
        "review_note": doc.get("review_note"),
        "reviewed_at": doc.get("reviewed_at"),
        "generated_at": doc["generated_at"],
    }


def to_summary(doc: Document) -> SummitRouteSummary:
    return SummitRouteSummary(**_summary_fields(doc))


def to_route(doc: Document) -> SummitRoute:
    return SummitRoute(**_summary_fields(doc), geom=doc["geom"], profile=doc.get("profile"))


async def list_routes(db: Database, status: str | None, q: str | None) -> tuple[list[Document], dict[str, int]]:
    query: Document = {}
    if status:
        query["status"] = status
    if q and (nq := normalize(q)):
        query["peak_name"] = {"$regex": _loose_pattern(nq), "$options": "i"}
    docs = [
        doc
        async for doc in db[SUMMIT_ROUTES]
        .find(query, {"geom": 0, "profile": 0})
        .sort([("peak_name", 1), ("length_m", 1)])
        .limit(LIST_LIMIT)
    ]
    counts = {"proposed": 0, "approved": 0, "rejected": 0}
    async for row in await db[SUMMIT_ROUTES].aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}]):
        counts[row["_id"]] = row["n"]
    return docs, counts


async def get_route(db: Database, route_id: uuid.UUID) -> Document:
    doc = await db[SUMMIT_ROUTES].find_one({"_id": route_id})
    if not doc:
        raise AppError("not_found", 404, "Summit ascent not found.")
    return doc


async def review(db: Database, route_id: uuid.UUID, payload: ReviewIn, editor: Editor) -> tuple[Document, Document]:
    before = await get_route(db, route_id)
    now = datetime.now(UTC)
    reviewed = payload.decision != "proposed"
    changes = {
        "status": payload.decision,
        "review_note": (payload.note or "").strip() or None,
        "reviewed_by": editor.user.id if reviewed else None,
        "reviewed_at": now if reviewed else None,
        "updated_at": now,
    }
    await db[SUMMIT_ROUTES].update_one({"_id": route_id}, {"$set": changes})
    return before, {**before, **changes}


async def approved_for_peak(db: Database, peak_id: uuid.UUID) -> list[Document]:
    return [
        doc
        async for doc in db[SUMMIT_ROUTES]
        .find({"peak_id": peak_id, "status": "approved"})
        .sort("length_m", 1)
    ]


def audit_view(doc: Document) -> dict[str, Any]:
    return {"status": doc.get("status"), "review_note": doc.get("review_note")}


SEARCH_LIMIT = 20


async def approved_search(
    db: Database,
    bbox: tuple[float, float, float, float] | None,
    q: str | None,
    area_id: uuid.UUID | None,
) -> list[Document]:
    """Approved ascents for the trails list: in the map's box, for the searched peak or start, in a
    massif (any of their marked trails in it). Shortest first."""
    query: Document = {"status": "approved"}
    if bbox:
        west, south, east, north = bbox
        ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
        query["geom"] = {"$geoIntersects": {"$geometry": {"type": "Polygon", "coordinates": [ring]}}}
    if q and (nq := normalize(q)):
        words = [w for w in nq.split() if w not in PLACE_KIND_WORDS]
        if not words:
            return []
        query["$and"] = [
            {
                "$or": [
                    {"peak_name": {"$regex": _loose_pattern(word), "$options": "i"}},
                    {"start.name": {"$regex": _loose_pattern(word), "$options": "i"}},
                ]
            }
            for word in words
        ]
    if area_id:
        trail_ids = await db[m.TRAIL_AREAS].distinct("trail_id", {"area_id": area_id})
        query["legs.trail_id"] = {"$in": trail_ids}
    return [
        doc
        async for doc in db[SUMMIT_ROUTES]
        .find(query, {"geom": 0, "profile": 0})
        .sort([("peak_name", 1), ("length_m", 1)])
        .limit(SEARCH_LIMIT)
    ]
