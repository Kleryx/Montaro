"""Vector tiles of the active alerts (layer `alerts`), the replacement of `tiles.alerts(z, x, y)`.

The set is small and changes when an editor acts, so tiles are built on request from MongoDB
instead of being baked into a PMTiles archive.
"""

from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
from pyproj import Transformer
from shapely.geometry import box, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.alerts.schema import ALERTS
from montaro_api.modules.alerts.service import active_filter

EXTENT = 4096
WORLD = 20037508.342789244
MAX_ZOOM = 22
_to_mercator = Transformer.from_crs(4326, 3857, always_xy=True).transform
_to_lonlat = Transformer.from_crs(3857, 4326, always_xy=True).transform


def tile_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    """Web Mercator bounds (west, south, east, north) of tile z/x/y."""
    size = 2 * WORLD / 2**z
    west = -WORLD + x * size
    north = WORLD - y * size
    return west, north - size, west + size, north


async def build_tile(db: Database, z: int, x: int, y: int) -> bytes:
    west, south, east, north = bounds = tile_bounds(z, x, y)
    margin = (east - west) * 64 / EXTENT
    window = box(west - margin, south - margin, east + margin, north + margin)
    lonlat = transform(_to_lonlat, window)
    query: dict[str, Any] = {
        **active_filter(m.now()),
        "geometry": {"$geoIntersects": {"$geometry": lonlat.__geo_interface__}},
    }
    features = []
    async for alert in db[ALERTS].find(query):
        geometry = transform(_to_mercator, shape(alert["geometry"])).intersection(window)
        if geometry.is_empty:
            continue
        properties = {
            "alert_id": str(alert["_id"]),
            "type": alert["type"],
            "severity": alert["severity"],
            "title_ro": alert["title"]["ro"],
        }
        if alert["title"].get("en"):  # MVT has no null: an unknown title is left out
            properties["title_en"] = alert["title"]["en"]
        features.append({"geometry": geometry.wkb, "properties": properties})
    layer = {"name": "alerts", "features": features}
    data: bytes = mapbox_vector_tile.encode(
        [layer], default_options={"quantize_bounds": bounds, "extents": EXTENT}
    )
    return data
