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
from montaro_api.modules.mapconfig.weather import build_weather, fetch_weather_index

CACHE_CONTROL = "max-age=300"

router = APIRouter(prefix="/map", tags=["map"])


class LegendStop(BaseModel):
    value: float
    color: str
    opacity: float


class WeatherLayer(BaseModel):
    unit: str
    legend: list[LegendStop]
    # Accumulated quantities (precipitation): the period each value covers, ending at the hour.
    period_hours: int | None


class WeatherHour(BaseModel):
    step: int
    valid_time: str
    # Layer → URL of a PMTiles archive (raster PNG), read with HTTP range requests.
    sources: dict[str, str]


class WeatherConfig(BaseModel):
    run: str | None
    format: str
    attribution: str
    attribution_url: str
    license: str
    grid_km: float | None
    layers: dict[str, WeatherLayer]
    hours: list[WeatherHour]


class MapConfig(BaseModel):
    data_version: str
    tiles_base_url: str
    sources: dict[str, str | None]
    sprite: str | None
    glyphs: str | None
    attribution: list[str]
    max_bounds: list[float]
    weather: WeatherConfig


@router.get("/config", response_model=MapConfig)
async def map_config(
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    settings: Annotated[MapConfigSettings, Depends(get_mapconfig_settings)],
) -> JSONResponse:
    """Public. A layer Martin does not serve is null; the client hides it.

    Clients append `?v=<data_version>` to the tile URLs so a new data version bypasses caches.
    `weather.hours` lists the ECMWF forecast hours still ahead; empty means no weather layers.
    The ECMWF attribution in `weather` is shown while a weather layer is on.
    """
    catalog = await fetch_catalog(settings, redis)
    body = build_config(settings, catalog, await latest_data_version(db))
    body["weather"] = build_weather(settings, await fetch_weather_index(settings, redis))
    return JSONResponse(MapConfig(**body).model_dump(), headers={"Cache-Control": CACHE_CONTROL})
