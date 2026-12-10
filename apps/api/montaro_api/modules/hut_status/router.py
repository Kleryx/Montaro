"""GET and PUT /api/v1/pois/{id}/hut-status, and GET /api/v1/pois/hut-status for the map."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.hut_status import service
from montaro_api.modules.hut_status.schemas import HutsOnMap, HutStatusIn, HutStatusOut
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/pois", tags=["hut_status"])

Db = Annotated[Database, Depends(get_db)]
Locale = Annotated[str, Depends(request_locale)]


def parse_bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return None
    try:
        west, south, east, north = (float(part) for part in raw.split(","))
    except ValueError:
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.") from None
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.")
    return west, south, east, north


@router.get("/hut-status", response_model=HutsOnMap)
async def map_statuses(
    db: Db, bbox: Annotated[str | None, Query(description="west,south,east,north")] = None
) -> HutsOnMap:
    """Every hut and refuge with its status, for the map (#715); `unknown` without a recent one."""
    return await service.map_huts(db, parse_bbox(bbox))


@router.get("/{poi_id}/hut-status", response_model=HutStatusOut)
async def get_status(poi_id: str, db: Db, locale: Locale) -> HutStatusOut:
    """The keeper's declaration; `unknown` when there is none or it is older than 14 days."""
    return await service.read(db, poi_id, locale)


@router.put("/{poi_id}/hut-status", response_model=HutStatusOut)
async def put_status(
    poi_id: str,
    payload: HutStatusIn,
    request: Request,
    db: Db,
    locale: Locale,
    current: Annotated[CurrentUser, Depends(get_current_user)],
) -> HutStatusOut:
    ip = request.client.host if request.client else None
    return await service.update(db, current, poi_id, payload, locale, ip)
