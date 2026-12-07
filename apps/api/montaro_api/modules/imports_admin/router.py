"""Monitoring of data imports (admin only, read-only: imports are never started from here)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.imports_admin import service
from montaro_api.modules.imports_admin.schemas import (
    IssuePage,
    Kind,
    ReportOut,
    RunDetail,
    RunPage,
    Severity,
)

router = APIRouter(tags=["imports_admin"])

Db = Annotated[Database, Depends(get_db)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]
Paging = Annotated[PageParams, Depends(page_params)]


@router.get("/admin/imports", response_model=RunPage)
async def list_runs(db: Db, _: Admin, page: Paging, kind: Kind | None = None) -> RunPage:
    return await service.list_runs(db, kind, page)


@router.get("/admin/imports/{run_id}", response_model=RunDetail)
async def get_run(run_id: uuid.UUID, db: Db, _: Admin) -> RunDetail:
    return await service.get_run(db, run_id)


@router.get("/admin/imports/{run_id}/issues", response_model=IssuePage)
async def list_issues(
    run_id: uuid.UUID,
    db: Db,
    _: Admin,
    page: Paging,
    severity: Severity | None = None,
    code: Annotated[str | None, Query(max_length=100)] = None,
) -> IssuePage:
    return await service.list_issues(db, run_id, severity, code, page)


@router.get("/admin/imports/{run_id}/report", response_model=ReportOut)
async def get_report(run_id: uuid.UUID, db: Db, _: Admin) -> ReportOut:
    return await service.get_report(db, run_id)
