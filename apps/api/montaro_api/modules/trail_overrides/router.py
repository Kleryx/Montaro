"""Editors' endpoints for the local corrections of trails (`/admin/...`)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.pagination import Page, PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.trail_overrides import service
from montaro_api.modules.trail_overrides.schemas import (
    ListedOverride,
    Override,
    OverrideIn,
    OverrideList,
)

router = APIRouter(tags=["trail_overrides"])

Db = Annotated[Database, Depends(get_db)]
Editor = Annotated[CurrentUser, Depends(require_roles("editor", "admin"))]


async def _audit(
    db: Database,
    request: Request,
    editor: CurrentUser,
    action: str,
    trail_id: uuid.UUID,
    before: Document | None,
    after: Document | None,
) -> None:
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.id, action, "trail", str(trail_id), service.audit_view(before),
        service.audit_view(after), ip,
    )  # fmt: skip


async def _one(db: Database, doc: Document) -> Override:
    authors = await service._authors(db, {doc["created_by"]} if doc.get("created_by") else set())  # noqa: SLF001
    return service.to_override(doc, authors)


@router.get("/admin/trails/{slug}/overrides", response_model=OverrideList)
async def list_overrides(slug: str, db: Db, _: Editor) -> OverrideList:
    trail = await service.find_trail(db, slug)
    return OverrideList(items=await service.list_for_trail(db, trail))


@router.put("/admin/trails/{slug}/overrides/{field}", response_model=Override)
async def put_override(
    slug: str, field: str, payload: OverrideIn, request: Request, db: Db, editor: Editor
) -> Override:
    trail = await service.find_trail(db, slug)
    after, before = await service.upsert(db, trail, field, payload, editor.id)
    await _audit(db, request, editor, "trail_override.set", trail["_id"], before, after)
    await service.apply_now(trail["_id"])
    return await _one(db, after)


@router.delete("/admin/trails/{slug}/overrides/{field}", status_code=204)
async def delete_override(
    slug: str, field: str, request: Request, db: Db, editor: Editor
) -> Response:
    trail = await service.find_trail(db, slug)
    before = await service.remove(db, trail, field)
    await _audit(db, request, editor, "trail_override.delete", trail["_id"], before, None)
    await service.apply_now(trail["_id"])  # puts the original OSM value back
    return Response(status_code=204)


@router.get("/admin/overrides", response_model=Page[ListedOverride])
async def list_by_status(
    db: Db,
    _: Editor,
    params: Annotated[PageParams, Depends(page_params)],
    status: Annotated[Literal["active", "needs_review"], Query()] = "needs_review",
) -> Page[ListedOverride]:
    return await service.list_by_status(db, status, params)


@router.post("/admin/overrides/{override_id:uuid}/confirm", response_model=Override)
async def confirm_override(
    override_id: uuid.UUID, request: Request, db: Db, editor: Editor
) -> Override:
    after, before, trail = await service.confirm(db, override_id)
    await _audit(db, request, editor, "trail_override.confirm", trail["_id"], before, after)
    return await _one(db, after)
