"""Builds the map configuration from Martin's catalog and the latest data version."""

import json
from datetime import UTC, datetime
from typing import Any

import httpx
from redis.asyncio import Redis

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.http import http_client
from montaro_api.modules.mapconfig.schema import MAP_DATA_VERSIONS
from montaro_api.modules.mapconfig.settings import MapConfigSettings

# Every layer the clients know about. A layer missing from Martin's catalog is sent as null.
SOURCES = (
    "basemap",
    "trails",
    "trailheads",
    "pois",
    "contours",
    "terrain",
    "slope",
    "satellite",
    "alerts",
    "hazards",
    "signal",
)
SPRITE_ID = "montaro"
ATTRIBUTION = [
    "© OpenStreetMap contributors",
    "© OpenMapTiles",
    "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
    "provided under COPERNICUS by the European Union and ESA; all rights reserved",
]
# Romania with a small margin: [west, south, east, north].
MAX_BOUNDS = [19.5, 43.3, 30.5, 48.6]

CATALOG_CACHE_KEY = "mapconfig:martin_catalog"
CATALOG_CACHE_TTL_S = 60
CATALOG_TIMEOUT_S = 5.0
NO_DATA_VERSION = "0"


async def fetch_catalog(settings: MapConfigSettings, redis: Redis) -> dict[str, Any]:
    """Martin's `/catalog`, cached in Redis for 60 s. Raises 503 when Martin cannot be read."""
    cached = await redis.get(CATALOG_CACHE_KEY)
    if cached:
        catalog: dict[str, Any] = json.loads(cached)
        return catalog
    url = settings.martin_internal_url.rstrip("/") + "/catalog"
    try:
        async with http_client(timeout=CATALOG_TIMEOUT_S) as client:
            response = await client.get(url)
            response.raise_for_status()
            catalog = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise AppError(
            "provider_unavailable", 503, "The map tile server is not available."
        ) from exc
    if not isinstance(catalog, dict):
        raise AppError("provider_unavailable", 503, "The map tile server is not available.")
    await redis.set(CATALOG_CACHE_KEY, json.dumps(catalog), ex=CATALOG_CACHE_TTL_S)
    return catalog


def _iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


async def latest_data_version(db: Database) -> str:
    doc = await db[MAP_DATA_VERSIONS].find_one({}, sort=[("version", -1)])
    return _iso(doc["version"]) if doc else NO_DATA_VERSION


def build_config(
    settings: MapConfigSettings, catalog: dict[str, Any], data_version: str
) -> dict[str, Any]:
    base = settings.tiles_public_url.rstrip("/")
    tiles = catalog.get("tiles") or {}
    sprites = catalog.get("sprites") or {}
    fonts = catalog.get("fonts") or {}
    return {
        "data_version": data_version,
        "tiles_base_url": base,
        "sources": {name: f"{base}/{name}" if name in tiles else None for name in SOURCES},
        "sprite": f"{base}/sprite/{SPRITE_ID}" if SPRITE_ID in sprites else None,
        "glyphs": f"{base}/font/{{fontstack}}/{{range}}" if fonts else None,
        "attribution": ATTRIBUTION,
        "max_bounds": MAX_BOUNDS,
    }
