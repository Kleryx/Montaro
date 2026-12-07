"""GET /api/v1/map/config: where the clients load map layers from."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.redis import redis_client
from montaro_api.modules.mapconfig.service import build_config, fetch_catalog, latest_data_version
from montaro_api.modules.mapconfig.settings import MapConfigSettings, get_mapconfig_settings

CACHE_CONTROL = "max-age=300"

router = APIRouter(prefix="/map", tags=["map"])


class MapConfig(BaseModel):
    data_version: str
    tiles_base_url: str
    sources: dict[str, str | None]
    sprite: str | None
    glyphs: str | None
    attribution: list[str]
    max_bounds: list[float]


@router.get("/config", response_model=MapConfig)
async def map_config(
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    settings: Annotated[MapConfigSettings, Depends(get_mapconfig_settings)],
) -> JSONResponse:
    """Public. A layer Martin does not serve is null; the client hides it.

    Clients append `?v=<data_version>` to the tile URLs so a new data version bypasses caches.
    """
    catalog = await fetch_catalog(settings, redis)
    body = build_config(settings, catalog, await latest_data_version(db))
    return JSONResponse(MapConfig(**body).model_dump(), headers={"Cache-Control": CACHE_CONTROL})
