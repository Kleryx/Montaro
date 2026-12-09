"""Writing, listing and marking team testing notes."""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.feedback_notes.schema import FEEDBACK_NOTES
from montaro_api.modules.feedback_notes.schemas import (
    Author,
    FeedbackNoteIn,
    FeedbackNoteOut,
    FeedbackNotePage,
    FeedbackNoteUpdate,
    NoteContext,
)


def not_found() -> AppError:
    return AppError("not_found", 404, "Note not found.")


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )  # fmt: skip


async def create_note(db: Database, user_id: uuid.UUID, payload: FeedbackNoteIn) -> Document:
    stamp = m.now()
    doc = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "type": payload.type,
        "text": payload.text,
        "url": payload.url,
        "page_title": payload.page_title or None,
        "context": payload.context.model_dump(),
        "status": "nou",
        "issue_url": None,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[FEEDBACK_NOTES].insert_one(doc)
    return doc


def _after(page: PageParams) -> dict[str, Any]:
    if page.cursor is None:
        return {}
    try:
        when = datetime.fromtimestamp(int(page.cursor.k) / 1000, tz=UTC)
        last = uuid.UUID(page.cursor.id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise _invalid_cursor() from exc
    return {"$or": [{"created_at": {"$lt": when}}, {"created_at": when, "_id": {"$lt": last}}]}


async def _authors(db: Database, docs: list[Document]) -> dict[uuid.UUID, str | None]:
    ids = list({d["user_id"] for d in docs})
    users = db[m.USERS].find({"_id": {"$in": ids}}, {"display_name": 1})
    return {u["_id"]: u.get("display_name") async for u in users}


def to_out(doc: Document, display_name: str | None) -> FeedbackNoteOut:
    return FeedbackNoteOut(
        id=doc["_id"],
        type=doc["type"],
        text=doc["text"],
        url=doc["url"],
        page_title=doc.get("page_title"),
        context=NoteContext(**(doc.get("context") or {})),
        author=Author(id=doc["user_id"], display_name=display_name),
        status=doc["status"],
        issue_url=doc.get("issue_url"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


async def list_notes(db: Database, status: str | None, page: PageParams) -> FeedbackNotePage:
    query: dict[str, Any] = {"status": status} if status else {}
    after = _after(page)
    if after:
        query = {"$and": [query, after]} if query else after
    docs = [
        d
        async for d in db[FEEDBACK_NOTES]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    names = await _authors(db, docs)
    next_cursor = None
    if more and docs:
        last = docs[-1]
        stamp = last["created_at"].replace(tzinfo=last["created_at"].tzinfo or UTC)
        next_cursor = encode_cursor(int(stamp.timestamp() * 1000), last["_id"])
    return FeedbackNotePage(
        items=[to_out(d, names.get(d["user_id"])) for d in docs], next_cursor=next_cursor
    )


async def get_note(db: Database, note_id: uuid.UUID) -> FeedbackNoteOut:
    doc = await db[FEEDBACK_NOTES].find_one({"_id": note_id})
    if doc is None:
        raise not_found()
    return to_out(doc, (await _authors(db, [doc])).get(doc["user_id"]))


async def update_note(
    db: Database, note_id: uuid.UUID, payload: FeedbackNoteUpdate
) -> FeedbackNoteOut:
    changes: dict[str, Any] = {}
    if "status" in payload.model_fields_set and payload.status is not None:
        changes["status"] = payload.status
    if "issue_url" in payload.model_fields_set:
        changes["issue_url"] = payload.issue_url or None
    if changes:
        result = await db[FEEDBACK_NOTES].update_one({"_id": note_id}, {"$set": m.touch(changes)})
        if result.matched_count == 0:
            raise not_found()
    return await get_note(db, note_id)
