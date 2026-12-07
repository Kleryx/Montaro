"""Reading the audit log. Nothing here writes: entries can be neither changed nor deleted."""

import csv
import io
import json
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.audit_admin.schemas import Actor, AuditEntry, AuditPage

EXPORT_LIMIT = 10_000
CSV_COLUMNS = (
    "id",
    "created_at",
    "actor_id",
    "actor",
    "action",
    "target_type",
    "target_id",
    "before",
    "after",
    "ip_prefix",
)
# A cell starting with one of these is read as a formula by spreadsheet programs.
_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


@dataclass(frozen=True)
class Filters:
    actor_id: uuid.UUID | None = None
    action: str | None = None
    target_type: str | None = None
    target_id: str | None = None
    since: datetime | None = None
    until: datetime | None = None


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )  # fmt: skip


def build_query(filters: Filters) -> dict[str, Any]:
    if filters.since and filters.until and filters.since > filters.until:
        raise _invalid("from", "after_to")
    query: dict[str, Any] = {}
    for field, value in (
        ("actor_id", filters.actor_id),
        ("action", filters.action),
        ("target_type", filters.target_type),
        ("target_id", filters.target_id),
    ):
        if value is not None:
            query[field] = value
    if filters.since or filters.until:
        span: dict[str, datetime] = {}
        if filters.since:
            span["$gte"] = filters.since
        if filters.until:
            span["$lte"] = filters.until
        query["created_at"] = span
    return query


def _after(cursor_k: Any, cursor_id: str) -> dict[str, Any]:
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = ObjectId(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError, InvalidId) as exc:
        raise _invalid("cursor", "invalid") from exc
    return {"$or": [{"created_at": {"$lt": when}}, {"created_at": when, "_id": {"$lt": last}}]}


async def _actors(db: Database, docs: list[Document]) -> dict[uuid.UUID, str]:
    ids = list({d["actor_id"] for d in docs if d.get("actor_id") is not None})
    if not ids:
        return {}
    cursor = db[m.USERS].find({"_id": {"$in": ids}}, projection={"display_name": 1})
    return {u["_id"]: u["display_name"] async for u in cursor}


def _entry(doc: Document, names: dict[uuid.UUID, str]) -> AuditEntry:
    actor_id = doc.get("actor_id")
    actor = Actor(id=actor_id, display_name=names.get(actor_id, "")) if actor_id else None
    return AuditEntry(
        id=str(doc["_id"]),
        actor=actor,
        action=doc["action"],
        target_type=doc.get("target_type"),
        target_id=doc.get("target_id"),
        before=doc.get("before"),
        after=doc.get("after"),
        ip_prefix=doc.get("ip_prefix"),
        created_at=doc["created_at"],
    )


async def list_entries(db: Database, filters: Filters, page: PageParams) -> AuditPage:
    """Newest first. The actor is `null` when the account was deleted (`forget_actor`)."""
    query = build_query(filters)
    if page.cursor is not None:
        query = {"$and": [query, _after(page.cursor.k, page.cursor.id)]}
    docs = [
        d
        async for d in db[m.AUDIT_LOG]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    names = await _actors(db, docs)
    next_cursor = (
        encode_cursor(int(docs[-1]["created_at"].timestamp() * 1000), docs[-1]["_id"])
        if more
        else None
    )
    return AuditPage(items=[_entry(d, names) for d in docs], next_cursor=next_cursor)


def _cell(value: Any) -> str:
    if value is None:
        return ""
    text = (
        json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)
        if isinstance(value, dict)
        else str(value)
    )
    return f"'{text}" if text.startswith(_FORMULA_START) else text


async def export_csv(db: Database, filters: Filters) -> str:
    """The filtered entries, newest first; more than `EXPORT_LIMIT` rows is `export_too_large`."""
    query = build_query(filters)
    if await db[m.AUDIT_LOG].count_documents(query, limit=EXPORT_LIMIT + 1) > EXPORT_LIMIT:
        raise AppError(
            "export_too_large",
            422,
            f"The export has more than {EXPORT_LIMIT} rows: narrow the filters.",
            {"max_rows": EXPORT_LIMIT},
        )
    docs = [
        d
        async for d in db[m.AUDIT_LOG]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(EXPORT_LIMIT)
    ]
    names = await _actors(db, docs)
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(CSV_COLUMNS)
    for doc in docs:
        entry = _entry(doc, names)
        writer.writerow(
            [
                _cell(entry.id),
                _cell(entry.created_at.isoformat()),
                _cell(entry.actor.id if entry.actor else None),
                _cell(entry.actor.display_name if entry.actor else None),
                _cell(entry.action),
                _cell(entry.target_type),
                _cell(entry.target_id),
                _cell(entry.before),
                _cell(entry.after),
                _cell(entry.ip_prefix),
            ]
        )
    return out.getvalue()
