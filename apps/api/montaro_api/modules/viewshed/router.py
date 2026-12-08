"""GET /api/v1/pois/{id}/visible-peaks."""

from typing import Annotated

from fastapi import APIRouter, Depends
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.redis import redis_client
from montaro_api.modules.pois.service import get_active_poi
from montaro_api.modules.viewshed.schemas import VisiblePeaks
from montaro_api.modules.viewshed.service import visible_peaks
from montaro_api.modules.viewshed.settings import get_viewshed_settings

router = APIRouter(prefix="/pois", tags=["pois"])


def dem_path() -> str | None:
    """Path of the DEM mosaic; `None` when it is not configured (overridden in tests)."""
    return get_viewshed_settings().dem_path


@router.get(
    "/{poi_id}/visible-peaks",
    response_model=VisiblePeaks,
    responses={
        404: {"description": "not_found"},
        422: {"description": "unsupported_poi_category"},
        503: {"description": "provider_not_configured, provider_unavailable, computation_timeout"},
    },
)
async def poi_visible_peaks(
    poi_id: str,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    dem: Annotated[str | None, Depends(dem_path)],
) -> VisiblePeaks:
    """Named peaks visible from a peak or viewpoint, by bearing. Model based, never a promise."""
    poi = await get_active_poi(db, poi_id)
    return await visible_peaks(db, redis, poi, dem)
