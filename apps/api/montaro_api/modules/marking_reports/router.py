"""Marking reports: create and list (public), and the editors' list, status and export."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.alerts.service import Editor, get_editor
from montaro_api.modules.marking_reports import admin_export, service
from montaro_api.modules.marking_reports.schemas import (
    AdminMarkingReport,
    AdminMarkingReportList,
    MarkingReportIn,
    PublicMarkingReport,
    PublicMarkingReportList,
    StatusPatch,
)

router = APIRouter(tags=["marking_reports"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
EditorDep = Annotated[Editor, Depends(get_editor)]


@router.post("/marking-reports", response_model=PublicMarkingReport, status_code=201)
async def create(payload: MarkingReportIn, db: Db, current: User) -> PublicMarkingReport:
    user = await service.require_verified(db, current.id)
    doc = await service.create_report(db, user, payload)
    return (await service.to_public(db, [doc]))[0]


@router.get("/marking-reports", response_model=PublicMarkingReportList)
async def list_open(
    db: Db, bbox: Annotated[str | None, Query(description="west,south,east,north")] = None
) -> PublicMarkingReportList:
    """Open reports, without the author."""
    return PublicMarkingReportList(
        items=await service.to_public(db, await service.list_open(db, bbox))
    )


@router.get("/admin/marking-reports", response_model=AdminMarkingReportList)
async def admin_list(
    db: Db,
    editor: EditorDep,
    status: str | None = None,
    area_id: uuid.UUID | None = None,
) -> AdminMarkingReportList:
    docs = await service.list_for_editor(db, editor, status, area_id)
    return AdminMarkingReportList(items=await service.to_admin(db, docs))


@router.get("/admin/marking-reports/export")
async def admin_export_reports(
    db: Db,
    editor: EditorDep,
    format: Literal["geojson", "csv"] = "geojson",  # noqa: A002 - the query parameter is `format`
    area_id: uuid.UUID | None = None,
    status: str = "open",
) -> Response:
    """`status=all` exports every status; the default is `open`."""
    docs = await service.list_for_editor(
        db, editor, None if status == "all" else status, area_id, service.EXPORT_LIMIT
    )
    reports = await service.to_admin(db, docs)
    if format == "csv":
        return Response(
            admin_export.to_csv(reports).encode("utf-8-sig"),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="marking-reports.csv"'},
        )
    return Response(
        admin_export.to_geojson(reports),
        media_type="application/geo+json",
        headers={"Content-Disposition": 'attachment; filename="marking-reports.geojson"'},
    )


@router.patch("/admin/marking-reports/{report_id}", response_model=AdminMarkingReport)
async def admin_update(
    report_id: uuid.UUID, payload: StatusPatch, request: Request, db: Db, editor: EditorDep
) -> AdminMarkingReport:
    after, before = await service.update_status(db, editor, report_id, payload)
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.user.id, "marking_report.update", "marking_report", str(report_id),
        service.audit_view(before), service.audit_view(after), ip,
    )  # fmt: skip
    return (await service.to_admin(db, [after]))[0]
