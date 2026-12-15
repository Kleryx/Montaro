"""Approved ascents of a peak, and the editors' review of the proposals."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, get_db
from montaro_api.modules.alerts.service import Editor, get_editor
from montaro_api.modules.summit_routes import service
from montaro_api.modules.summit_routes.schemas import (
    PeakSummitRoutes,
    ReviewIn,
    Status,
    SummitRoute,
    SummitRouteList,
    SummitRouteSearch,
)
from montaro_api.modules.trails.service import parse_bbox

router = APIRouter(tags=["summit_routes"])

Db = Annotated[Database, Depends(get_db)]
EditorDep = Annotated[Editor, Depends(get_editor)]


@router.get("/pois/{poi_id}/summit-routes", response_model=PeakSummitRoutes)
async def peak_summit_routes(poi_id: uuid.UUID, db: Db) -> PeakSummitRoutes:
    """Ascents to this peak composed of marked trails, only those an editor approved."""
    docs = await service.approved_for_peak(db, poi_id)
    return PeakSummitRoutes(items=[service.to_route(d) for d in docs])


@router.get("/summit-routes", response_model=SummitRouteSearch)
async def search_summit_routes(
    db: Db,
    bbox: Annotated[str | None, Query(description="minLon,minLat,maxLon,maxLat")] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    area_id: uuid.UUID | None = None,
) -> SummitRouteSearch:
    """Approved ascents for the trails list and search; empty when none matches."""
    docs = await service.approved_search(db, parse_bbox(bbox) if bbox else None, q, area_id)
    return SummitRouteSearch(items=[service.to_summary(d) for d in docs])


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
    return service.to_route(await service.get_route(db, route_id))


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
    return service.to_route(after)
