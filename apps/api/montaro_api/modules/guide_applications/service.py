"""Guide applications: a guide applies and uploads the attestation, an admin checks it by hand.

Nothing is automatic. The attestation is private (bucket `data`, never a public URL); only an
admin gets a short-lived link. A guide is public only after an admin approved the application
with a written verification note, the guide keeps it `published`, and the account is active.
Public pages show "verified" and the date, never the attestation, and the contact only when
the guide ticked `contact_public`.
"""

import uuid
from datetime import datetime, timedelta
from typing import Any

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.core.storage import Storage, storage
from montaro_api.core.text import normalize
from montaro_api.modules.guide_applications.schema import (
    GUIDE_APPLICATIONS,
    MAX_ATTESTATION_BYTES,
)
from montaro_api.modules.guide_applications.schemas import (
    AdminApplication,
    AdminApplicationPage,
    ApplicantOut,
    AreaRef,
    AttestationLink,
    CreatedApplication,
    GuideApplicationIn,
    OwnApplication,
    OwnApplicationList,
    Status,
    UploadTicket,
    VerifiedGuide,
    VerifiedGuidePage,
)

UPLOAD_TTL = timedelta(minutes=15)
VIEW_TTL_S = 300
NOT_FOUND = AppError("not_found", 404, "Application not found.")
MAGIC = {
    "application/pdf": (b"%PDF-",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
}


def private_files() -> Storage:
    return storage("data")


def attestation_key(application_id: uuid.UUID) -> str:
    return f"guide-attestations/{application_id}"


def _ms(value: datetime) -> datetime:
    return value.replace(microsecond=value.microsecond // 1000 * 1000)


def _field_error(field: str, issue: str, message: str, **extra: Any) -> AppError:
    return AppError(
        "validation_error",
        422,
        message,
        {"fields": [{"field": field, "issue": issue, **extra}]},
    )


async def _require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id, "deleted_at": None})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def _areas(db: Database, area_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not area_ids:
        return {}
    cursor = db[m.AREAS].find({"_id": {"$in": area_ids}, "status": "active"}, {"name": 1})
    return {a["_id"]: a["name"] async for a in cursor}


def _refs(doc: Document, names: dict[uuid.UUID, str]) -> list[AreaRef]:
    refs = [AreaRef(id=i, name=names[i]) for i in doc["area_ids"] if i in names]
    return sorted(refs, key=lambda a: normalize(a.name) or "")


async def _all_names(db: Database, docs: list[Document]) -> dict[uuid.UUID, str]:
    return await _areas(db, list({i for d in docs for i in d["area_ids"]}))


def _own(doc: Document, names: dict[uuid.UUID, str]) -> OwnApplication:
    return OwnApplication(
        id=doc["_id"],
        display_name=doc["display_name"],
        bio=doc["bio"],
        languages=doc["languages"],
        areas=_refs(doc, names),
        years_experience=doc["years_experience"],
        certification_label=doc["certification_label"],
        contact_url=doc["contact_url"],
        contact_public=doc["contact_public"],
        published=doc["published"],
        status=doc["status"],
        verified_at=doc["verified_at"],
        decided_at=doc["decided_at"],
        note=doc["note"],
        created_at=doc["created_at"],
    )


async def create_application(
    db: Database, user_id: uuid.UUID, body: GuideApplicationIn
) -> CreatedApplication:
    await _require_verified(db, user_id)
    names = await _areas(db, body.area_ids)
    unknown = [str(i) for i in body.area_ids if i not in names]
    if unknown:
        raise _field_error("area_ids", "unknown", "The request is not valid.", values=unknown)
    open_one = await db[GUIDE_APPLICATIONS].find_one({"user_id": user_id, "is_open": True})
    if open_one is not None and open_one["status"] != "uploading":
        raise AppError(
            "application_exists", 409, "You already have a guide application in progress."
        )
    if open_one is not None:  # an earlier upload that was never completed
        await db[GUIDE_APPLICATIONS].delete_one({"_id": open_one["_id"]})
    now = _ms(m.now())
    application_id = uuid.uuid4()
    doc: Document = {
        "_id": application_id,
        "user_id": user_id,
        "display_name": body.display_name,
        "display_name_normalized": normalize(body.display_name),
        "bio": body.bio,
        "languages": body.languages,
        "area_ids": body.area_ids,
        "years_experience": body.years_experience,
        "certification_label": body.certification_label,
        "contact_url": body.contact_url,
        "contact_public": body.contact_public,
        "attestation": {
            "key": attestation_key(application_id),
            "content_type": body.attestation.content_type,
            "size_bytes": body.attestation.size_bytes,
        },
        "status": "uploading",
        "is_open": True,
        "published": body.published,
        "decided_by": None,
        "decided_at": None,
        "verified_at": None,
        "note": None,
        "verification_note": None,
        "created_at": now,
        "updated_at": now,
    }
    url = await private_files().presign_put(
        attestation_key(application_id),
        body.attestation.content_type,
        int(UPLOAD_TTL.total_seconds()),
    )
    try:
        await db[GUIDE_APPLICATIONS].insert_one(doc)
    except DuplicateKeyError as exc:  # a concurrent request won the race
        raise AppError(
            "application_exists", 409, "You already have a guide application in progress."
        ) from exc
    return CreatedApplication(
        application=_own(doc, names),
        upload=UploadTicket(upload_url=url, expires_at=now + UPLOAD_TTL),
    )


async def complete_upload(
    db: Database, user_id: uuid.UUID, application_id: uuid.UUID
) -> OwnApplication:
    """Checks the uploaded file (size and real file signature) and sends the application in."""
    doc = await db[GUIDE_APPLICATIONS].find_one({"_id": application_id, "user_id": user_id})
    if doc is None:
        raise NOT_FOUND
    if doc["status"] != "uploading":
        raise AppError("already_submitted", 409, "This application was already sent.")
    key = doc["attestation"]["key"]
    files = private_files()
    try:
        data = await files.get(key)
    except AppError as exc:
        if exc.code == "not_found":
            raise AppError(
                "upload_missing", 422, "The attestation file was not uploaded."
            ) from exc
        raise
    content_type = doc["attestation"]["content_type"]
    if not data or len(data) > MAX_ATTESTATION_BYTES:
        await files.delete(key)
        raise AppError("file_too_large", 413, "The attestation must be at most 5 MB.")
    if not any(data.startswith(sig) for sig in MAGIC[content_type]):
        await files.delete(key)
        raise AppError("unsupported_media_type", 415, "Use a PDF, JPEG or PNG file.")
    updated = await db[GUIDE_APPLICATIONS].find_one_and_update(
        {"_id": application_id, "status": "uploading"},
        {
            "$set": {
                "status": "pending",
                "attestation.size_bytes": len(data),
                "updated_at": m.now(),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise AppError("already_submitted", 409, "This application was already sent.")
    return _own(updated, await _all_names(db, [updated]))


async def list_own(db: Database, user_id: uuid.UUID) -> OwnApplicationList:
    docs = [
        d
        async for d in db[GUIDE_APPLICATIONS]
        .find({"user_id": user_id, "status": {"$ne": "uploading"}})
        .sort([("created_at", -1)])
    ]
    names = await _all_names(db, docs)
    return OwnApplicationList(items=[_own(d, names) for d in docs])


async def set_published(
    db: Database, user_id: uuid.UUID, application_id: uuid.UUID, published: bool
) -> OwnApplication:
    doc = await db[GUIDE_APPLICATIONS].find_one_and_update(
        {"_id": application_id, "user_id": user_id, "status": {"$ne": "uploading"}},
        {"$set": {"published": published, "updated_at": m.now()}},
        return_document=ReturnDocument.AFTER,
    )
    if doc is None:
        raise NOT_FOUND
    return _own(doc, await _all_names(db, [doc]))


async def remove_files(docs: list[Document]) -> None:
    for d in docs:
        if d.get("attestation"):
            await private_files().delete(d["attestation"]["key"])


async def delete_own(db: Database, user_id: uuid.UUID, application_id: uuid.UUID) -> None:
    """The guide withdraws: the application and the attestation file are deleted."""
    doc = await db[GUIDE_APPLICATIONS].find_one({"_id": application_id, "user_id": user_id})
    if doc is None:
        raise NOT_FOUND
    await remove_files([doc])
    await db[GUIDE_APPLICATIONS].delete_one({"_id": application_id, "user_id": user_id})


# ---- admin -------------------------------------------------------------------------------


async def _to_admin(db: Database, docs: list[Document]) -> list[AdminApplication]:
    names = await _all_names(db, docs)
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
        att = d.get("attestation")
        out.append(
            AdminApplication(
                **_own(d, names).model_dump(),
                user=applicant,
                attestation_content_type=att["content_type"] if att else None,
                attestation_size_bytes=att["size_bytes"] if att else None,
                decided_by=d["decided_by"],
                verification_note=d.get("verification_note"),
            )
        )
    return out


def _after(cursor_k: Any, cursor_id: str) -> dict[str, Any]:
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise _field_error("cursor", "invalid", "The request is not valid.") from exc
    return {"$or": [{"created_at": {"$gt": when}}, {"created_at": when, "_id": {"$gt": last}}]}


async def list_admin(
    db: Database, status: Status | None, page: PageParams
) -> AdminApplicationPage:
    """The queue, oldest first. Applications whose file was not uploaded yet are not shown."""
    query: dict[str, Any] = {"status": status} if status else {"status": {"$ne": "uploading"}}
    if page.cursor is not None:
        query = {"$and": [query, _after(page.cursor.k, page.cursor.id)]}
    docs = [
        d
        async for d in db[GUIDE_APPLICATIONS]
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
    return AdminApplicationPage(items=await _to_admin(db, docs), next_cursor=next_cursor)


async def attestation_link(
    db: Database, application_id: uuid.UUID, actor_id: uuid.UUID, ip: str | None
) -> AttestationLink:
    doc = await db[GUIDE_APPLICATIONS].find_one({"_id": application_id})
    if doc is None or not doc.get("attestation") or doc["status"] == "uploading":
        raise NOT_FOUND
    url = await private_files().presign_get(doc["attestation"]["key"], VIEW_TTL_S)
    await record_audit(
        db, actor_id, "guide_applications.view_attestation", "guide_application",
        str(application_id), None, {"user_id": str(doc["user_id"])}, ip,
    )  # fmt: skip
    return AttestationLink(
        url=url,
        content_type=doc["attestation"]["content_type"],
        expires_at=m.now() + timedelta(seconds=VIEW_TTL_S),
    )


def _audit_form(doc: Document) -> dict[str, Any]:
    return {
        "status": doc["status"],
        "user_id": str(doc["user_id"]),
        "display_name": doc["display_name"],
        "verified_at": doc["verified_at"].isoformat() if doc["verified_at"] else None,
    }


async def _decide(
    db: Database,
    application_id: uuid.UUID,
    actor_id: uuid.UUID,
    *,
    expected: str,
    status: str,
    note: str,
    ip: str | None,
    verified: bool,
    action: str,
) -> AdminApplication:
    before = await db[GUIDE_APPLICATIONS].find_one({"_id": application_id})
    if before is None or before["status"] == "uploading":
        raise NOT_FOUND
    now = m.now()
    changes: Document = {
        "status": status,
        "is_open": status == "approved",
        "decided_by": actor_id,
        "decided_at": now,
        "updated_at": now,
    }
    if verified:  # verified only with a written note about the real check that was made
        changes.update(verified_at=now, verification_note=note, note=None)
    else:
        changes.update(note=note, verified_at=None)
    doc = await db[GUIDE_APPLICATIONS].find_one_and_update(
        {"_id": application_id, "status": expected},
        {"$set": changes},
        return_document=ReturnDocument.AFTER,
    )
    if doc is None:
        raise AppError("request_already_decided", 409, "This application changed in the meantime.")
    if not verified and doc.get("attestation"):
        # A refused or revoked guide keeps no document with us.
        await remove_files([doc])
        await db[GUIDE_APPLICATIONS].update_one({"_id": application_id}, {"$set": {"attestation": None}})
        doc["attestation"] = None
    await record_audit(
        db, actor_id, action, "guide_application", str(application_id),
        _audit_form(before), {**_audit_form(doc), "note": note}, ip,
    )  # fmt: skip
    return (await _to_admin(db, [doc]))[0]


async def approve(
    db: Database, application_id: uuid.UUID, actor_id: uuid.UUID, note: str, ip: str | None
) -> AdminApplication:
    """`note` is the proof: what the admin checked (for example the issuer's confirmation)."""
    return await _decide(
        db, application_id, actor_id, expected="pending", status="approved", note=note,
        ip=ip, verified=True, action="guide_applications.approve",
    )  # fmt: skip


async def reject(
    db: Database, application_id: uuid.UUID, actor_id: uuid.UUID, note: str, ip: str | None
) -> AdminApplication:
    return await _decide(
        db, application_id, actor_id, expected="pending", status="rejected", note=note,
        ip=ip, verified=False, action="guide_applications.reject",
    )  # fmt: skip


async def revoke(
    db: Database, application_id: uuid.UUID, actor_id: uuid.UUID, note: str, ip: str | None
) -> AdminApplication:
    return await _decide(
        db, application_id, actor_id, expected="approved", status="revoked", note=note,
        ip=ip, verified=False, action="guide_applications.revoke",
    )  # fmt: skip


# ---- public ------------------------------------------------------------------------------


async def _active_users(db: Database, user_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not user_ids:
        return set()
    users = db[m.USERS].find(
        {
            "_id": {"$in": user_ids},
            "deleted_at": None,
            "$or": [{"banned_until": None}, {"banned_until": {"$lte": m.now()}}],
        },
        {"_id": 1},
    )
    return {u["_id"] async for u in users}


def _public(doc: Document, names: dict[uuid.UUID, str]) -> VerifiedGuide:
    return VerifiedGuide(
        id=doc["_id"],
        display_name=doc["display_name"],
        bio=doc["bio"],
        languages=doc["languages"],
        areas=_refs(doc, names),
        years_experience=doc["years_experience"],
        certification_label=doc["certification_label"],
        contact_url=doc["contact_url"] if doc["contact_public"] else None,
        verified_at=doc["verified_at"],
    )


async def list_verified(
    db: Database, area_id: uuid.UUID | None, page: PageParams
) -> VerifiedGuidePage:
    query: dict[str, Any] = {"status": "approved", "published": True, "verified_at": {"$ne": None}}
    if area_id is not None:
        query["area_ids"] = area_id
    if page.cursor is not None:
        try:
            after = uuid.UUID(page.cursor.id)
        except ValueError as exc:
            raise _field_error("cursor", "invalid", "The request is not valid.") from exc
        query["$or"] = [
            {"display_name_normalized": {"$gt": page.cursor.k}},
            {"display_name_normalized": page.cursor.k, "_id": {"$gt": after}},
        ]
    docs = [
        d
        async for d in db[GUIDE_APPLICATIONS]
        .find(query)
        .sort([("display_name_normalized", 1), ("_id", 1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    active = await _active_users(db, [d["user_id"] for d in docs])
    visible = [d for d in docs if d["user_id"] in active]
    names = await _all_names(db, visible)
    last = docs[-1] if docs else None
    cursor = encode_cursor(last["display_name_normalized"], last["_id"]) if more and last else None
    return VerifiedGuidePage(items=[_public(d, names) for d in visible], next_cursor=cursor)
