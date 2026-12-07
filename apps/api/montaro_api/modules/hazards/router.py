"""Hazard reports: create, list, confirm and tiles."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.hazards import service
from montaro_api.modules.hazards.schemas import HazardIn, HazardList, HazardOut
from montaro_api.modules.hazards.tiles import MAX_ZOOM, build_tile

router = APIRouter(tags=["hazards"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
MVT = "application/vnd.mapbox-vector-tile"


@router.post("/hazards", response_model=HazardOut, status_code=201)
async def create(payload: HazardIn, db: Db, current: User) -> HazardOut:
    user = await service.require_verified(db, current.id)
    doc = await service.create_hazard(db, user, payload)
    return (await service.to_out(db, [doc]))[0]


@router.get("/hazards", response_model=HazardList)
async def list_(
    db: Db,
    bbox: Annotated[str | None, Query(description="west,south,east,north")] = None,
    trail_slug: str | None = None,
) -> HazardList:
    docs = await service.list_hazards(db, bbox=bbox, trail_slug=trail_slug)
    return HazardList(items=await service.to_out(db, docs))


@router.post("/hazards/{hazard_id}/confirm", response_model=HazardOut)
async def confirm(hazard_id: uuid.UUID, db: Db, current: User) -> HazardOut:
    await service.require_verified(db, current.id)
    doc = await service.confirm_hazard(db, current.id, hazard_id)
    return (await service.to_out(db, [doc]))[0]


@router.get("/tiles/hazards/{z}/{x}/{y}.mvt")
async def tile(db: Db, z: int, x: int, y: int) -> Response:
    if not (0 <= z <= MAX_ZOOM and 0 <= x < 2**z and 0 <= y < 2**z):
        raise AppError("not_found", 404, "Tile not found.")
    return Response(
        await build_tile(db, z, x, y),
        media_type=MVT,
        headers={"Cache-Control": "public, max-age=60"},
    )
