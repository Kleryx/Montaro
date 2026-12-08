"""Consent to anonymous park statistics, and the statistics for park administrations."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.park_insights import service
from montaro_api.modules.park_insights.csv_export import to_csv
from montaro_api.modules.park_insights.schema import MIN_USERS
from montaro_api.modules.park_insights.schemas import InsightsOut, OptInIn, OptInOut
from montaro_api.modules.park_insights.service import Viewer, get_viewer

router = APIRouter(tags=["park-insights"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
ViewerDep = Annotated[Viewer, Depends(get_viewer)]


@router.get("/me/aggregate-opt-in", response_model=OptInOut)
async def get_opt_in(db: Db, user: User) -> OptInOut:
    return OptInOut(enabled=await service.is_enabled(db, user.id))


@router.put("/me/aggregate-opt-in", response_model=OptInOut)
async def put_opt_in(payload: OptInIn, db: Db, user: User) -> OptInOut:
    return OptInOut(enabled=await service.set_enabled(db, user.id, payload.enabled))


@router.get("/admin/insights", response_model=InsightsOut)
async def insights(
    db: Db,
    viewer: ViewerDep,
    area_id: Annotated[uuid.UUID | None, Query()] = None,
    since: Annotated[date | None, Query(alias="from")] = None,
    until: Annotated[date | None, Query(alias="to")] = None,
) -> InsightsOut:
    rows = await service.list_insights(db, viewer, area_id, since, until)
    return InsightsOut(min_users=MIN_USERS, items=rows)


@router.get("/admin/insights/export.csv")
async def export_insights(
    db: Db,
    viewer: ViewerDep,
    area_id: Annotated[uuid.UUID | None, Query()] = None,
    since: Annotated[date | None, Query(alias="from")] = None,
    until: Annotated[date | None, Query(alias="to")] = None,
) -> Response:
    rows = await service.list_insights(db, viewer, area_id, since, until)
    return Response(
        to_csv(rows).encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="park-insights.csv"'},
    )
