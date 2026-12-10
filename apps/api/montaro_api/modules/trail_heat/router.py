"""GET /api/v1/trail-heat: the published layer (public map data, anonymous by construction)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_heat import service
from montaro_api.modules.trail_heat.schemas import TrailHeatOut

router = APIRouter(tags=["trail-heat"])

Db = Annotated[Database, Depends(get_db)]


def _bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return None
    try:
        west, south, east, north = (float(part) for part in raw.split(","))
    except ValueError:
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.") from None
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise AppError("invalid_bbox", 422, "bbox must be west,south,east,north.")
    return west, south, east, north


@router.get("/trail-heat", response_model=TrailHeatOut)
async def trail_heat(
    db: Db, bbox: Annotated[str | None, Query(description="west,south,east,north")] = None
) -> TrailHeatOut:
    return await service.read_layer(db, _bbox(bbox))
