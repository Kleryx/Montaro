"""Flags, the moderation queue and decisions. Handlers come from `modules/*/moderation.py`."""

import uuid
from collections.abc import Mapping
from datetime import datetime, timedelta
from functools import lru_cache
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.core.registry import collect_moderation_handlers
from montaro_api.modules.moderation.schema import FLAGS, MODERATION_ITEMS, WARNINGS
from montaro_api.modules.moderation.schemas import (
    DecisionIn,
    FlagIn,
    Item,
    ItemPage,
    NOT_FLAGGABLE,
    Preview,
    PreviewAuthor,
    Target,
    Warning_,
    WarningPage,
)

AUTO_HIDE_AT = 3
PENDING_LIMIT = 100

Handlers = Mapping[str, Any]


@lru_cache
def _discovered() -> dict[str, Any]:
    return collect_moderation_handlers()


async def get_handlers() -> Handlers:
    """FastAPI dependency; tests replace it with simulated handlers."""
    return _discovered()


def handler_for(handlers: Handlers, target_type: str) -> Any:
    handler = handlers.get(target_type)
    if handler is None:
        raise AppError("unsupported_target", 422, "This content type cannot be moderated yet.")
    return handler


def _ms(value: datetime) -> datetime:
    return value.replace(microsecond=value.microsecond // 1000 * 1000)


# --- flags -----------------------------------------------------------------------------------


async def create_flag(
    db: Database, handlers: Handlers, user_id: uuid.UUID, payload: FlagIn
) -> Document:
    target = payload.target
    if target.type in NOT_FLAGGABLE:
        raise AppError(
            "not_flaggable", 422, "This kind of content cannot be flagged.",
            {"fields": [{"field": "target.type", "issue": "not_flaggable"}]},
        )  # fmt: skip
    handler = handler_for(handlers, target.type)
    if await handler.preview(db, target.id) is None:
        raise AppError("not_found", 404, "The content does not exist.")
    flag: Document = {
        "_id": uuid.uuid4(),
        "target_type": target.type,
        "target_id": target.id,
        "user_id": user_id,
        "reason": payload.reason,
        "text": payload.text,
        "created_at": _ms(m.now()),
    }
    try:
        await db[FLAGS].insert_one(flag)
    except DuplicateKeyError as exc:
        raise AppError("already_flagged", 409, "You already flagged this content.") from exc

    key = {"target_type": target.type, "target_id": target.id}
    # A flag on content whose earlier case was closed opens a new case.
    await db[MODERATION_ITEMS].update_one(
        {**key, "status": "resolved"},
        {
            "$set": {
                "status": "open",
                "flags_count": 0,
                "reasons": [],
                "auto_hidden": False,
                "resolved_at": None,
                "resolved_by": None,
                "decision": None,
                "note": None,
            }
        },
    )
    item = await db[MODERATION_ITEMS].find_one_and_update(
        key,
        {
            "$inc": {"flags_count": 1},
            "$addToSet": {"reasons": payload.reason},
            "$setOnInsert": {
                "_id": uuid.uuid4(),
                "status": "open",
                "auto_hidden": False,
                "created_at": flag["created_at"],
            },
        },
        upsert=True,
        return_document=True,
    )
    if item is None:  # pragma: no cover - upsert always returns the document
        raise AppError("internal_error", 500, "The flag could not be recorded.")
    if item["flags_count"] >= AUTO_HIDE_AT and not item["auto_hidden"]:
        claimed = await db[MODERATION_ITEMS].find_one_and_update(
            {"_id": item["_id"], "auto_hidden": False}, {"$set": {"auto_hidden": True}}
        )
        if claimed is not None:  # only one request hides it
            await handler.hide(db, target.id)
            await record_audit(
                db, None, "moderation.auto_hide", target.type, str(target.id),
                {"flags_count": item["flags_count"] - 1},
                {"flags_count": item["flags_count"], "item_id": str(item["_id"])},
                None,
            )  # fmt: skip
    return flag


# --- queue -----------------------------------------------------------------------------------


async def _sync_pending(db: Database, handlers: Handlers) -> dict[str, list[uuid.UUID]]:
    """Content that waits for pre-moderation gets a queue item too (one per target). Returns the
    ids waiting, by type."""
    waiting: dict[str, list[uuid.UUID]] = {}
    for target_type, handler in handlers.items():
        list_pending = getattr(handler, "list_pending", None)
        if list_pending is None:
            continue
        for pending in await list_pending(db, PENDING_LIMIT):
            waiting.setdefault(target_type, []).append(pending["id"])
            await db[MODERATION_ITEMS].update_one(
                {"target_type": target_type, "target_id": pending["id"]},
                {
                    "$setOnInsert": {
                        "_id": uuid.uuid4(),
                        "status": "open",
                        "flags_count": 0,
                        "reasons": [],
                        "auto_hidden": False,
                        "created_at": _ms(pending["created_at"]),
                    }
                },
                upsert=True,
            )
    return waiting


async def _preview(db: Database, handlers: Handlers, item: Document) -> Preview | None:
    handler = handlers.get(item["target_type"])
    if handler is None:
        return Preview(text=None, image_url=None, author=PreviewAuthor(id=None, display_name=""))
    data = await handler.preview(db, item["target_id"])
    if data is None:
        return None
    author = data.get("author") or {}
    return Preview(
        text=data.get("text"),
        image_url=data.get("image_url"),
        author=PreviewAuthor(id=author.get("id"), display_name=author.get("display_name", "")),
    )


def _item(doc: Document, preview: Preview) -> Item:
    return Item(
        id=doc["_id"],
        target=Target(type=doc["target_type"], id=doc["target_id"]),
        flags_count=doc["flags_count"],
        reasons=doc["reasons"],
        preview=preview,
        auto_hidden=doc["auto_hidden"],
        created_at=doc["created_at"],
        status=doc["status"],
    )


def _after(cursor_k: Any, cursor_id: str, direction: int) -> dict[str, Any]:
    invalid = AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )  # fmt: skip
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise invalid from exc
    op = "$gt" if direction == 1 else "$lt"
    return {"$or": [{"created_at": {op: when}}, {"created_at": when, "_id": {op: last}}]}


async def list_queue(
    db: Database,
    handlers: Handlers,
    page: PageParams,
    status: str,
    target_type: str | None,
) -> ItemPage:
    """Open items are oldest first; resolved ones newest first."""
    waiting: dict[str, list[uuid.UUID]] = {}
    if status == "open":
        waiting = await _sync_pending(db, handlers)
    direction = 1 if status == "open" else -1
    query: dict[str, Any] = {"status": status}
    if status == "open":
        # Old flags on content that is not flagged any more (photos, #1025) stay in the database
        # but leave the queue; content of that kind that waits for pre-moderation stays.
        query["$nor"] = [
            {
                "target_type": kind,
                "flags_count": {"$gt": 0},
                "target_id": {"$nin": waiting.get(kind, [])},
            }
            for kind in sorted(NOT_FLAGGABLE)
        ]
    if target_type:
        query["target_type"] = target_type
    if page.cursor is not None:
        query = {"$and": [query, _after(page.cursor.k, page.cursor.id, direction)]}

    items: list[Item] = []
    last: Document | None = None
    more = False
    cursor = db[MODERATION_ITEMS].find(query).sort([("created_at", direction), ("_id", direction)])
    async for doc in cursor:
        if len(items) == page.limit:
            more = True
            break
        last = doc
        preview = await _preview(db, handlers, doc)
        if preview is None:  # the content is gone: close the case instead of showing a hole
            await db[MODERATION_ITEMS].update_one(
                {"_id": doc["_id"], "status": "open"},
                {
                    "$set": {
                        "status": "resolved",
                        "decision": "target_missing",
                        "resolved_at": m.now(),
                    }
                },
            )
            continue
        items.append(_item(doc, preview))
    next_cursor = (
        encode_cursor(int(last["created_at"].timestamp() * 1000), last["_id"])
        if more and last
        else None
    )
    return ItemPage(items=items, next_cursor=next_cursor)


# --- warnings --------------------------------------------------------------------------------


async def _warn(
    db: Database, user_id: uuid.UUID, target_type: str, target_id: uuid.UUID, note: str | None
) -> None:
    """Records the warning (always shown to the person) and tells them in the app and by the
    channels they chose. A failed notification does not undo the warning."""
    await db[WARNINGS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "target_type": target_type,
            "target_id": target_id,
            "note": note,
            "created_at": _ms(m.now()),
        }
    )
    try:
        from montaro_api.modules.notifications.service import notify  # noqa: PLC0415

        await notify(
            db, user_id, "community_warning",
            title={"ro": "Avertisment de la moderatori", "en": "Warning from the moderators"},
            body={
                "ro": "Un conținut al tău a încălcat regulile comunității. Citește regulile și "
                "ține cont de ele data viitoare.",
                "en": "Something you posted broke the community rules. Please read the rules and "
                "keep them in mind next time.",
            },
            url="/community/rules",
        )  # fmt: skip
    except Exception:  # noqa: BLE001
        pass


async def list_warnings(db: Database, user_id: uuid.UUID, page: PageParams) -> WarningPage:
    """The warnings the person received, newest first."""
    rows = [
        w
        async for w in db[WARNINGS]
        .find({"user_id": user_id})
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit)
    ]
    return WarningPage(
        items=[
            Warning_(
                id=w["_id"],
                target=Target(type=w["target_type"], id=w["target_id"]),
                note=w.get("note"),
                created_at=w["created_at"],
            )
            for w in rows
        ],
        next_cursor=None,
    )


# --- decisions -------------------------------------------------------------------------------


async def decide(
    db: Database,
    handlers: Handlers,
    actor_id: uuid.UUID,
    item_id: uuid.UUID,
    payload: DecisionIn,
    ip: str | None,
) -> Item:
    doc = await db[MODERATION_ITEMS].find_one({"_id": item_id})
    if doc is None:
        raise AppError("not_found", 404, "Moderation item not found.")
    if doc["status"] == "resolved":
        raise AppError("conflict", 409, "This item was already decided.")
    handler = handler_for(handlers, doc["target_type"])
    days = payload.ban_user_days or 0
    if days and payload.action in ("approve", "warn"):
        raise AppError(
            "validation_error", 422, "A user is not suspended by an approval or a warning."
        )

    target_id = doc["target_id"]
    preview = await handler.preview(db, target_id)
    author_id = (preview or {}).get("author", {}).get("id") if preview else None

    if payload.action == "approve":
        await handler.unhide(db, target_id)
    elif payload.action == "warn":
        # The content stays as it is (hidden stays hidden); the author gets a warning.
        if author_id is None:
            raise AppError("validation_error", 422, "The content has no author to warn.")
        await _warn(db, author_id, doc["target_type"], target_id, payload.note)
    elif payload.action == "hide":
        await handler.hide(db, target_id)
    else:
        await handler.delete(db, target_id)

    banned_until: datetime | None = None
    if days and author_id is not None:
        banned_until = m.now() + timedelta(days=days)
        await db[m.USERS].update_one({"_id": author_id}, {"$max": {"banned_until": banned_until}})

    stamp = m.now()
    claimed = await db[MODERATION_ITEMS].find_one_and_update(
        {"_id": item_id, "status": "open"},
        {
            "$set": {
                "status": "resolved",
                "resolved_at": stamp,
                "resolved_by": actor_id,
                "decision": payload.action,
                "note": payload.note,
            }
        },
        return_document=True,
    )
    if claimed is None:
        raise AppError("conflict", 409, "This item was already decided.")
    await record_audit(
        db, actor_id, f"moderation.{payload.action}", doc["target_type"], str(target_id),
        {"status": "open", "flags_count": doc["flags_count"], "auto_hidden": doc["auto_hidden"]},
        {
            "item_id": str(item_id),
            "note": payload.note,
            "ban_user_days": days or None,
            "banned_user_id": str(author_id) if banned_until and author_id else None,
        },
        ip,
    )  # fmt: skip
    shown = preview or {}
    return _item(
        claimed,
        Preview(
            text=shown.get("text"),
            image_url=shown.get("image_url"),
            author=PreviewAuthor(
                id=(shown.get("author") or {}).get("id"),
                display_name=(shown.get("author") or {}).get("display_name", ""),
            ),
        ),
    )
