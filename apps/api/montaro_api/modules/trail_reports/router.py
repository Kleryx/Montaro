"""GET and POST /api/v1/trails/{slug}/reports."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.trail_reports import service
from montaro_api.modules.trail_reports.schemas import (
    TrailReport,
    TrailReportIn,
    TrailReportPage,
)
from montaro_api.modules.trust.dependencies import require_trust_quota
from montaro_api.modules.trust.service import TrustQuota

router = APIRouter(prefix="/trails", tags=["trail_reports"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Quota = Annotated[TrustQuota, Depends(require_trust_quota("report"))]


@router.get("/{slug}/reports", response_model=TrailReportPage)
async def list_(
    slug: str, db: Db, page: Annotated[PageParams, Depends(page_params)]
) -> TrailReportPage:
    return await service.list_reports(db, slug, page)


@router.post("/{slug}/reports", response_model=TrailReport, status_code=201)
async def create(
    slug: str, payload: TrailReportIn, db: Db, current: User, quota: Quota
) -> TrailReport:
    user = await service.require_verified(db, current.id)
    doc = await service.create_report(db, user, slug, payload, quota)
    return (await service.to_out(db, [doc]))[0]
