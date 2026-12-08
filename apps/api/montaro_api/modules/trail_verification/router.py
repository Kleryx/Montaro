"""Verification of trails: public read and the editors' endpoints (`/admin/...`)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.pagination import Page, PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.trail_verification import service
from montaro_api.modules.trail_verification.schemas import (
    AdminVerification,
    PublicVerification,
    VerificationIn,
    VerifiedTrail,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(tags=["trail_verification"])

Db = Annotated[Database, Depends(get_db)]
Editor = Annotated[CurrentUser, Depends(require_roles("editor", "admin"))]


async def _audit(
    db: Database,
    request: Request,
    editor: CurrentUser,
    action: str,
    trail: Document,
    before: Document | None,
    after: Document | None,
) -> None:
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.id, action, "trail", str(trail["_id"]), service.audit_view(before),
        service.audit_view(after), ip,
    )  # fmt: skip


@router.get("/trails/{slug}/verification", response_model=PublicVerification)
async def get_verification(slug: str, db: Db) -> PublicVerification:
    """What was checked and when; it never says the trail is safe."""
    trail = await get_active_trail_by_slug(db, slug)
    return service.public_view(await service.require(db, trail), trail)


@router.get("/admin/trail-verifications", response_model=Page[VerifiedTrail])
async def list_verified(
    db: Db, _: Editor, params: Annotated[PageParams, Depends(page_params)]
) -> Page[VerifiedTrail]:
    return await service.list_verified(db, params)


@router.get("/admin/trails/{slug}/verification", response_model=AdminVerification)
async def admin_get_verification(slug: str, db: Db, _: Editor) -> AdminVerification:
    trail = await get_active_trail_by_slug(db, slug)
    return service.admin_view(await service.require(db, trail), trail)


@router.put("/admin/trails/{slug}/verification", response_model=AdminVerification)
async def put_verification(
    slug: str, payload: VerificationIn, request: Request, db: Db, editor: Editor
) -> AdminVerification:
    trail = await get_active_trail_by_slug(db, slug)
    after, before = await service.upsert(db, trail, payload, editor.id)
    await _audit(db, request, editor, "trail_verification.set", trail, before, after)
    return service.admin_view(after, trail)


@router.delete("/admin/trails/{slug}/verification", status_code=204)
async def delete_verification(slug: str, request: Request, db: Db, editor: Editor) -> Response:
    trail = await get_active_trail_by_slug(db, slug)
    before = await service.remove(db, trail)
    await _audit(db, request, editor, "trail_verification.delete", trail, before, None)
    return Response(status_code=204)
