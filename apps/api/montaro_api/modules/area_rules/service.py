"""Reads and writes of the protected-area rules."""

import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.alerts.service import Editor
from montaro_api.modules.area_rules.schema import AREA_RULES
from montaro_api.modules.area_rules.schemas import (
    AreaRulesOut,
    EditableArea,
    Rules,
    RulesIn,
)

FIELDS = ("dogs", "camping", "fires", "drones", "fee")
NOTES = ("fee_note", "other_ro", "other_en")
EMPTY = Rules(
    dogs="unknown", camping="unknown", fires="unknown", drones="unknown", fee="unknown",
    fee_note=None, other_ro=None, other_en=None, source_url=None, verified_at=None,
)  # fmt: skip


def _clean(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def validate_source(payload: RulesIn) -> tuple[str, datetime]:
    """A rule is saved only with an official source (https URL) and the date it was checked."""
    url = (payload.source_url or "").strip()
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or len(url) > 2000:
        raise AppError("source_required", 422, "An official source (https URL) is required.")
    if payload.verified_at is None:
        raise AppError("verified_at_required", 422, "The date the rules were checked is required.")
    verified_at = _aware(payload.verified_at)
    if verified_at > m.now():
        raise AppError("invalid_verified_at", 422, "The verification date cannot be in the future.")
    return url, verified_at


def to_rules(doc: Document | None) -> Rules:
    if doc is None:
        return EMPTY
    data: dict[str, Any] = {f: doc.get(f, "unknown") for f in FIELDS}
    data.update({f: doc.get(f) for f in NOTES})
    data["source_url"] = doc["source_url"]
    data["verified_at"] = _aware(doc["verified_at"])
    return Rules.model_validate(data)


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    if doc is None:
        return None
    view: dict[str, Any] = {f: doc.get(f, "unknown") for f in FIELDS}
    view.update({f: doc.get(f) for f in NOTES})
    view["source_url"] = doc["source_url"]
    view["verified_at"] = _aware(doc["verified_at"]).isoformat().replace("+00:00", "Z")
    return view


async def get_protected_area(db: Database, area_id: uuid.UUID) -> Document:
    area = await db[m.AREAS].find_one(
        {"_id": area_id, "kind": "protected_area", "status": "active"}, {"name": 1}
    )
    if area is None:
        raise AppError("not_found", 404, "Protected area not found.")
    return area


def ensure_may_edit(editor: Editor, area_id: uuid.UUID) -> None:
    """Editors and admins edit every area; a park admin only the areas they look after."""
    if editor.area_ids is not None and area_id not in editor.area_ids:
        raise AppError("forbidden", 403, "You do not have permission for this area.")


async def rules_for_trail(db: Database, trail_id: uuid.UUID) -> list[AreaRulesOut]:
    ids = await db[m.TRAIL_AREAS].distinct("area_id", {"trail_id": trail_id})
    areas = (
        await db[m.AREAS]
        .find({"_id": {"$in": ids}, "kind": "protected_area", "status": "active"}, {"name": 1})
        .sort("name_normalized", 1)
        .to_list(None)
    )
    docs = {d["_id"]: d for d in await db[AREA_RULES].find({"_id": {"$in": ids}}).to_list(None)}
    return [
        AreaRulesOut(area_id=a["_id"], name=a["name"], rules=to_rules(docs.get(a["_id"])))
        for a in areas
    ]


async def editable_areas(db: Database, editor: Editor) -> list[EditableArea]:
    query: dict[str, Any] = {"kind": "protected_area", "status": "active"}
    if editor.area_ids is not None:
        query["_id"] = {"$in": editor.area_ids}
    areas = await db[m.AREAS].find(query, {"name": 1}).sort("name_normalized", 1).to_list(None)
    with_rules = set(
        await db[AREA_RULES].distinct("_id", {"_id": {"$in": [a["_id"] for a in areas]}})
    )
    return [
        EditableArea(id=a["_id"], name=a["name"], has_rules=a["_id"] in with_rules) for a in areas
    ]


async def save_rules(
    db: Database, area_id: uuid.UUID, payload: RulesIn, user_id: uuid.UUID
) -> tuple[Document, Document | None]:
    """Replaces the rules of the area; returns the new and the previous document."""
    url, verified_at = validate_source(payload)
    before = await db[AREA_RULES].find_one({"_id": area_id})
    stamp = m.now()
    doc: Document = {
        "_id": area_id,
        "area_id": area_id,
        **{f: getattr(payload, f) for f in FIELDS},
        **{f: _clean(getattr(payload, f)) for f in NOTES},
        "source_url": url,
        "verified_at": verified_at,
        "updated_by": user_id,
        "created_at": before["created_at"] if before else stamp,
        "updated_at": stamp,
    }
    await db[AREA_RULES].replace_one({"_id": area_id}, doc, upsert=True)
    return doc, before
