"""Signal samples, consent and the `signal` tiles."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.signal_coverage import service
from montaro_api.modules.signal_coverage.schemas import ConsentIn, ConsentOut, SamplesIn
from montaro_api.modules.signal_coverage.tiles import MAX_ZOOM, MIN_ZOOM, build_tile

router = APIRouter(tags=["signal-coverage"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
MVT = "application/vnd.mapbox-vector-tile"


@router.post("/signal-samples", status_code=204)
async def submit(payload: SamplesIn, db: Db, current: User) -> Response:
    await service.add_samples(db, current.id, payload.samples)
    return Response(status_code=204)


@router.post("/me/signal-consent", response_model=ConsentOut)
async def consent(payload: ConsentIn, db: Db, current: User) -> ConsentOut:
    await service.set_consent(db, current.id, payload.enabled)
    return ConsentOut(enabled=payload.enabled)


@router.get("/tiles/signal/{z}/{x}/{y}.mvt")
async def tile(db: Db, z: int, x: int, y: int) -> Response:
    if not (MIN_ZOOM <= z <= MAX_ZOOM and 0 <= x < 2**z and 0 <= y < 2**z):
        raise AppError("not_found", 404, "Tile not found.")
    return Response(
        await build_tile(db, z, x, y),
        media_type=MVT,
        headers={"Cache-Control": "public, max-age=3600"},
    )
