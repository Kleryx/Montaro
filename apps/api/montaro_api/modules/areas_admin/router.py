"""Editors' endpoints for the editorial massif outlines (`/admin/areas`)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.areas_admin import service
from montaro_api.modules.areas_admin.schemas import AreaIn, AreaList, AreaOut, AreaPatch

router = APIRouter(tags=["areas_admin"])

Db = Annotated[Database, Depends(get_db)]
Editor = Annotated[CurrentUser, Depends(require_roles("editor", "admin"))]


async def _audit(
    db: Database,
    request: Request,
    editor: CurrentUser,
    action: str,
    after: Document | None,
    before: Document | None,
) -> None:
    target = after or before
    if target is None:
        raise ValueError("an audit entry needs a massif")
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.id, action, "area", str(target["_id"]), service.audit_view(before),
        service.audit_view(after), ip,
    )  # fmt: skip


async def _out(db: Database, doc: Document) -> AreaOut:
    count = await db[m.TRAIL_AREAS].count_documents({"area_id": doc["_id"]})
    return service.to_out(doc, count)


@router.get("/admin/areas", response_model=AreaList)
async def list_areas(db: Db, _: Editor, kind: Literal["massif"] = "massif") -> AreaList:
    return AreaList(items=await service.list_massifs(db))


@router.post("/admin/areas", response_model=AreaOut, status_code=201)
async def create_area(payload: AreaIn, request: Request, db: Db, editor: Editor) -> AreaOut:
    doc = await service.create_massif(db, payload.name, payload.geometry)
    await _audit(db, request, editor, "area.create", doc, None)
    return await _out(db, doc)


@router.patch("/admin/areas/{area_id}", response_model=AreaOut)
async def update_area(
    area_id: uuid.UUID, payload: AreaPatch, request: Request, db: Db, editor: Editor
) -> AreaOut:
    doc, before = await service.update_massif(
        db, area_id, payload.name if "name" in payload.model_fields_set else None,
        payload.geometry if "geometry" in payload.model_fields_set else None,
    )  # fmt: skip
    await _audit(db, request, editor, "area.update", doc, before)
    return await _out(db, doc)


@router.delete("/admin/areas/{area_id}", status_code=204)
async def delete_area(area_id: uuid.UUID, request: Request, db: Db, editor: Editor) -> Response:
    before = await service.delete_massif(db, area_id)
    await _audit(db, request, editor, "area.delete", None, before)
    return Response(status_code=204)
