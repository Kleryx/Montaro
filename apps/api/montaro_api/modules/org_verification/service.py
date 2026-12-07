"""Organization verification: users ask, an admin decides by hand.

Nothing is granted automatically. Approving grants exactly one role, with the scope the request
named: `park_admin` on the area, `hut_keeper` on the POI, `guide` without a scope, and
`salvamont` and `club` the `editor` role on the area. Every decision is written to the audit log
and the applicant gets an e-mail in their language. When the e-mail cannot be sent, the
decision stays and the request is marked `notified: false`, so the admin sees it.
"""

import uuid
from datetime import datetime
from typing import Any

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.mail import render_email, send_email
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.org_verification.schema import ORG_REQUESTS
from montaro_api.modules.org_verification.schemas import (
    AdminOrgRequestOut,
    AdminOrgRequestPage,
    ApplicantOut,
    OrgRequestIn,
    OrgRequestList,
    OrgRequestOut,
    ScopeOut,
    Status,
)

# org_type -> (role granted on approval, scope type the request must name; None = no scope)
GRANTS: dict[str, tuple[str, str | None]] = {
    "park_admin": ("park_admin", "area"),
    "hut_keeper": ("hut_keeper", "poi"),
    "guide": ("guide", None),
    "salvamont": ("editor", "area"),
    "club": ("editor", "area"),
}
SCOPE_COLLECTION = {"area": m.AREAS, "poi": m.POIS}

SUBJECTS = {
    "org_request_approved": {
        "ro": "Cererea ta de verificare Montaro a fost aprobată",
        "en": "Your Montaro verification request was approved",
    },
    "org_request_rejected": {
        "ro": "Cererea ta de verificare Montaro a fost respinsă",
        "en": "Your Montaro verification request was rejected",
    },
}

log = get_logger("montaro.org_verification")


def _field_error(field: str, issue: str, message: str) -> AppError:
    return AppError(
        "validation_error", 422, message, {"fields": [{"field": field, "issue": issue}]}
    )


async def _require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id, "deleted_at": None})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def _check_scope(db: Database, payload: OrgRequestIn) -> None:
    _, required = GRANTS[payload.org_type]
    if required is None:
        if payload.scope_type is not None or payload.scope_id is not None:
            raise _field_error("scope_type", "not_allowed", "This organization type has no scope.")
        return
    if payload.scope_type is None or payload.scope_type != required:
        raise _field_error("scope_type", "required", f"A scope of type {required} is required.")
    if payload.scope_id is None:
        raise _field_error("scope_id", "required", "scope_id is required.")
    if (
        await db[SCOPE_COLLECTION[payload.scope_type]].find_one(
            {"_id": payload.scope_id}, {"_id": 1}
        )
        is None
    ):
        raise _field_error("scope_id", "not_found", f"The {required} does not exist.")


async def _scope_names(db: Database, docs: list[Document]) -> dict[uuid.UUID, str | None]:
    names: dict[uuid.UUID, str | None] = {}
    for scope_type, collection in SCOPE_COLLECTION.items():
        ids = [d["scope_id"] for d in docs if d["scope_type"] == scope_type]
        if ids:
            async for row in db[collection].find({"_id": {"$in": ids}}, {"name": 1}):
                names[row["_id"]] = row.get("name")
    return names


def _base(doc: Document, names: dict[uuid.UUID, str | None]) -> dict[str, Any]:
    scope = (
        ScopeOut(type=doc["scope_type"], id=doc["scope_id"], name=names.get(doc["scope_id"]))
        if doc["scope_type"] is not None
        else None
    )
    return {
        "id": doc["_id"],
        "org_type": doc["org_type"],
        "org_name": doc["org_name"],
        "scope": scope,
        "proof_url": doc["proof_url"],
        "message": doc["message"],
        "status": doc["status"],
        "decided_at": doc["decided_at"],
        "note": doc["note"],
        "created_at": doc["created_at"],
    }


async def create_request(db: Database, user_id: uuid.UUID, payload: OrgRequestIn) -> OrgRequestOut:
    await _require_verified(db, user_id)
    await _check_scope(db, payload)
    pending = AppError(
        "pending_request_exists", 409, "You already have a verification request in progress."
    )
    if await db[ORG_REQUESTS].find_one({"user_id": user_id, "status": "pending"}, {"_id": 1}):
        raise pending
    doc = m.new_document(
        ORG_REQUESTS,
        user_id=user_id,
        org_type=payload.org_type,
        org_name=payload.org_name,
        scope_type=payload.scope_type,
        scope_id=payload.scope_id,
        proof_url=str(payload.proof_url) if payload.proof_url else None,
        message=(payload.message or "").strip() or None,
        status="pending",
        decided_by=None,
        decided_at=None,
        note=None,
        notified=None,
        created_at=m.now(),
    )
    try:
        await db[ORG_REQUESTS].insert_one(doc)
    except DuplicateKeyError as exc:  # a concurrent request won the race
        raise pending from exc
    return OrgRequestOut(**_base(doc, await _scope_names(db, [doc])))


async def list_own(db: Database, user_id: uuid.UUID) -> OrgRequestList:
    docs = [d async for d in db[ORG_REQUESTS].find({"user_id": user_id}).sort([("created_at", -1)])]
    names = await _scope_names(db, docs)
    return OrgRequestList(items=[OrgRequestOut(**_base(d, names)) for d in docs])


def _after(cursor_k: Any, cursor_id: str) -> dict[str, Any]:
    invalid = _field_error("cursor", "invalid", "The request is not valid.")
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise invalid from exc
    return {"$or": [{"created_at": {"$gt": when}}, {"created_at": when, "_id": {"$gt": last}}]}


async def _to_admin(db: Database, docs: list[Document]) -> list[AdminOrgRequestOut]:
    names = await _scope_names(db, docs)
    users = {
        u["_id"]: u
        async for u in db[m.USERS].find(
            {"_id": {"$in": [d["user_id"] for d in docs]}},
            {"email": 1, "display_name": 1, "deleted_at": 1},
        )
    }
    out = []
    for d in docs:
        user = users.get(d["user_id"])
        applicant = (
            ApplicantOut(id=user["_id"], email=user["email"], display_name=user["display_name"])
            if user is not None and user.get("deleted_at") is None
            else None
        )
        out.append(
            AdminOrgRequestOut(
                **_base(d, names),
                user=applicant,
                decided_by=d["decided_by"],
                notified=d.get("notified"),
            )
        )
    return out


async def list_admin(db: Database, status: Status | None, page: PageParams) -> AdminOrgRequestPage:
    """The queue: oldest first, so requests are decided in the order they arrived."""
    query: dict[str, Any] = {} if status is None else {"status": status}
    if page.cursor is not None:
        query = {"$and": [query, _after(page.cursor.k, page.cursor.id)]}
    docs = [
        d
        async for d in db[ORG_REQUESTS]
        .find(query)
        .sort([("created_at", 1), ("_id", 1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    next_cursor = (
        encode_cursor(int(docs[-1]["created_at"].timestamp() * 1000), docs[-1]["_id"])
        if more
        else None
    )
    return AdminOrgRequestPage(items=await _to_admin(db, docs), next_cursor=next_cursor)


async def _pending(db: Database, request_id: uuid.UUID) -> tuple[Document, Document]:
    doc = await db[ORG_REQUESTS].find_one({"_id": request_id})
    if doc is None:
        raise AppError("not_found", 404, "Request not found.")
    if doc["status"] != "pending":
        raise AppError("request_already_decided", 409, "This request was already decided.")
    user = await db[m.USERS].find_one({"_id": doc["user_id"], "deleted_at": None})
    if user is None:
        raise AppError("not_found", 404, "The applicant's account no longer exists.")
    return doc, user


async def _decide(
    db: Database, request_id: uuid.UUID, actor_id: uuid.UUID, status: str, note: str | None
) -> Document:
    decided = await db[ORG_REQUESTS].find_one_and_update(
        {"_id": request_id, "status": "pending"},
        {"$set": {"status": status, "decided_by": actor_id, "decided_at": m.now(), "note": note}},
        return_document=ReturnDocument.AFTER,
    )
    if decided is None:  # decided by someone else in the meantime
        raise AppError("request_already_decided", 409, "This request was already decided.")
    return decided


def _audit_form(doc: Document) -> dict[str, Any]:
    return {
        "status": doc["status"],
        "org_type": doc["org_type"],
        "org_name": doc["org_name"],
        "user_id": str(doc["user_id"]),
        "scope": (
            {"type": doc["scope_type"], "id": str(doc["scope_id"])} if doc["scope_type"] else None
        ),
    }


async def _notify(db: Database, doc: Document, user: Document, name: str) -> Document:
    locale = user["locale"] if user.get("locale") in SUBJECTS[name] else "ro"
    context = {
        "display_name": user["display_name"],
        "org_name": doc["org_name"],
        "note": doc["note"],
        "web_url": get_settings().web_url,
    }
    html, text = render_email("org_verification", name, locale, context)
    try:
        await send_email(user["email"], SUBJECTS[name][locale], html, text)
        notified = True
    except AppError:
        log.warning("org_request_email_failed", request_id=str(doc["_id"]))
        notified = False
    await db[ORG_REQUESTS].update_one({"_id": doc["_id"]}, {"$set": {"notified": notified}})
    return {**doc, "notified": notified}


async def approve(
    db: Database, request_id: uuid.UUID, actor_id: uuid.UUID, ip: str | None
) -> AdminOrgRequestOut:
    doc, user = await _pending(db, request_id)
    role, scope_type = GRANTS[doc["org_type"]]
    scope_id = doc["scope_id"] if scope_type else None
    if scope_type and (
        doc["scope_type"] != scope_type
        or await db[SCOPE_COLLECTION[scope_type]].find_one({"_id": scope_id}, {"_id": 1}) is None
    ):
        raise AppError("invalid_scope", 422, f"The {scope_type} of this request no longer exists.")
    decided = await _decide(db, request_id, actor_id, "approved", None)
    key = {"user_id": user["_id"], "role": role, "scope_type": scope_type, "scope_id": scope_id}
    await db[m.USER_ROLES].update_one(
        key,
        {"$setOnInsert": {"_id": uuid.uuid4(), "granted_at": m.now()}},
        upsert=True,
    )
    grant = {"role": role, "scope": {"type": scope_type, "id": str(scope_id)} if scope_id else None}
    await record_audit(
        db, actor_id, "org_requests.approve", "org_request", str(request_id),
        _audit_form(doc), {**_audit_form(decided), "granted": grant}, ip,
    )  # fmt: skip
    decided = await _notify(db, decided, user, "org_request_approved")
    return (await _to_admin(db, [decided]))[0]


async def reject(
    db: Database, request_id: uuid.UUID, actor_id: uuid.UUID, note: str, ip: str | None
) -> AdminOrgRequestOut:
    doc, user = await _pending(db, request_id)
    decided = await _decide(db, request_id, actor_id, "rejected", note)
    await record_audit(
        db, actor_id, "org_requests.reject", "org_request", str(request_id),
        _audit_form(doc), {**_audit_form(decided), "note": note}, ip,
    )  # fmt: skip
    decided = await _notify(db, decided, user, "org_request_rejected")
    return (await _to_admin(db, [decided]))[0]
