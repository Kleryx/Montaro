"""GET and PUT /api/v1/pois/{id}/hut-status."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.hut_status import service
from montaro_api.modules.hut_status.schemas import HutStatusIn, HutStatusOut
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/pois", tags=["hut_status"])

Db = Annotated[Database, Depends(get_db)]
Locale = Annotated[str, Depends(request_locale)]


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
