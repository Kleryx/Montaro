"""Audit log for administrators."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.audit_admin import service
from montaro_api.modules.audit_admin.schemas import AuditPage
from montaro_api.modules.audit_admin.service import Filters

router = APIRouter(tags=["audit"])

Db = Annotated[Database, Depends(get_db)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


def audit_filters(
    actor_id: Annotated[uuid.UUID | None, Query()] = None,
    action: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
    target_type: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
    target_id: Annotated[str | None, Query(min_length=1, max_length=200)] = None,
    since: Annotated[datetime | None, Query(alias="from")] = None,
    until: Annotated[datetime | None, Query(alias="to")] = None,
) -> Filters:
    return Filters(actor_id, action, target_type, target_id, since, until)


FilterParams = Annotated[Filters, Depends(audit_filters)]


@router.get("/admin/audit", response_model=AuditPage)
async def list_audit(
    db: Db, _: Admin, filters: FilterParams, page: Annotated[PageParams, Depends(page_params)]
) -> AuditPage:
    return await service.list_entries(db, filters, page)


@router.get("/admin/audit/export.csv")
async def export_audit(db: Db, _: Admin, filters: FilterParams) -> Response:
    body = await service.export_csv(db, filters)
    return Response(
        body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="audit.csv"'},
    )
