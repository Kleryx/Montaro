"""The editors' review of the proposed ascents; an approved one becomes an ordinary trail."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, get_db
from montaro_api.modules.alerts.service import Editor, get_editor
from montaro_api.modules.summit_routes import service
from montaro_api.modules.summit_routes.schemas import (
    ReviewIn,
    Status,
    SummitRoute,
    SummitRouteList,
)

router = APIRouter(tags=["summit_routes"])

Db = Annotated[Database, Depends(get_db)]
EditorDep = Annotated[Editor, Depends(get_editor)]


@router.get("/admin/summit-routes", response_model=SummitRouteList)
async def list_summit_routes(
    db: Db,
    editor: EditorDep,
    status: Status | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> SummitRouteList:
    service.ensure_editor(editor)
    docs, counts = await service.list_routes(db, status, q)
    return SummitRouteList(items=[service.to_summary(d) for d in docs], counts=counts)


@router.get("/admin/summit-routes/{route_id}", response_model=SummitRoute)
async def get_summit_route(route_id: uuid.UUID, db: Db, editor: EditorDep) -> SummitRoute:
    service.ensure_editor(editor)
    return await service.to_route_with_photos(db, await service.get_route(db, route_id))


@router.post("/admin/summit-routes/{route_id}/review", response_model=SummitRoute)
async def review_summit_route(
    route_id: uuid.UUID, payload: ReviewIn, request: Request, db: Db, editor: EditorDep
) -> SummitRoute:
    service.ensure_editor(editor)
    before, after = await service.review(db, route_id, payload, editor)
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.user.id, f"summit_route.{payload.decision}", "summit_route", str(route_id),
        service.audit_view(before), service.audit_view(after), ip,
    )  # fmt: skip
    return await service.to_route_with_photos(db, after)
