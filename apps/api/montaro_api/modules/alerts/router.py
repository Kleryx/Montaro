"""Public alert list and tiles, and the editors' endpoints (`/admin/alerts`)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.alerts import service
from montaro_api.modules.alerts.schemas import AlertIn, AlertList, AlertOut, AlertPatch
from montaro_api.modules.alerts.tiles import MAX_ZOOM, build_tile

router = APIRouter(tags=["alerts"])

Db = Annotated[Database, Depends(get_db)]
EditorDep = Annotated[service.Editor, Depends(service.get_editor)]
MVT = "application/vnd.mapbox-vector-tile"


@router.get("/alerts", response_model=AlertList)
async def list_alerts(
    db: Db,
    bbox: Annotated[str | None, Query(description="west,south,east,north")] = None,
    trail_slug: str | None = None,
    include_expired: bool = False,
) -> AlertList:
    docs = await service.list_alerts(
        db, bbox=bbox, trail_slug=trail_slug, include_expired=include_expired
    )
    return AlertList(items=[service.public(doc) for doc in docs])


@router.get("/tiles/alerts/{z}/{x}/{y}.mvt")
async def alerts_tile(db: Db, z: int, x: int, y: int) -> Response:
    if not (0 <= z <= MAX_ZOOM and 0 <= x < 2**z and 0 <= y < 2**z):
        raise AppError("not_found", 404, "Tile not found.")
    return Response(
        await build_tile(db, z, x, y),
        media_type=MVT,
        headers={"Cache-Control": "public, max-age=60"},
    )


async def _audit(
    db: Database,
    request: Request,
    editor: service.Editor,
    action: str,
    after: Document,
    before: Document | None,
) -> None:
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.user.id, action, "alert", str(after["_id"]), service.audit_view(before),
        service.audit_view(after), ip,
    )  # fmt: skip


@router.post("/admin/alerts", response_model=AlertOut, status_code=201)
async def create_alert(payload: AlertIn, request: Request, db: Db, editor: EditorDep) -> AlertOut:
    doc, _ = await service.create_alert(db, editor, payload)
    await _audit(db, request, editor, "alert.create", doc, None)
    return service.public(doc)


@router.patch("/admin/alerts/{alert_id}", response_model=AlertOut)
async def update_alert(
    alert_id: uuid.UUID, payload: AlertPatch, request: Request, db: Db, editor: EditorDep
) -> AlertOut:
    doc, before = await service.update_alert(db, editor, alert_id, payload)
    await _audit(db, request, editor, "alert.update", doc, before)
    return service.public(doc)


@router.post("/admin/alerts/{alert_id}/expire", response_model=AlertOut)
async def expire_alert(
    alert_id: uuid.UUID, request: Request, db: Db, editor: EditorDep
) -> AlertOut:
    doc, before = await service.expire_alert(db, editor, alert_id)
    if before["expired_at"] is None:
        await _audit(db, request, editor, "alert.expire", doc, before)
    return service.public(doc)
