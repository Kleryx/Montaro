"""Vector tiles of visible, unexpired hazards (layer `hazards`), replacing `tiles.hazards`."""

from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
from pyproj import Transformer
from shapely.geometry import box, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.hazards.schema import HAZARDS
from montaro_api.modules.hazards.service import active_filter

EXTENT = 4096
WORLD = 20037508.342789244
MAX_ZOOM = 22
_to_mercator = Transformer.from_crs(4326, 3857, always_xy=True).transform
_to_lonlat = Transformer.from_crs(3857, 4326, always_xy=True).transform


def tile_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    size = 2 * WORLD / 2**z
    west = -WORLD + x * size
    north = WORLD - y * size
    return west, north - size, west + size, north


async def build_tile(db: Database, z: int, x: int, y: int) -> bytes:
    west, south, east, north = bounds = tile_bounds(z, x, y)
    margin = (east - west) * 64 / EXTENT
    window = box(west - margin, south - margin, east + margin, north + margin)
    query: dict[str, Any] = {
        **active_filter(m.now()),
        "geometry": {
            "$geoIntersects": {"$geometry": transform(_to_lonlat, window).__geo_interface__}
        },
    }
    features = []
    async for hazard in db[HAZARDS].find(query):
        geometry = transform(_to_mercator, shape(hazard["geometry"]))
        if not window.contains(geometry):
            continue
        features.append(
            {
                "geometry": geometry.wkb,
                "properties": {
                    "hazard_id": str(hazard["_id"]),
                    "type": hazard["type"],
                    "observed_at": hazard["observed_at"].isoformat().replace("+00:00", "Z"),
                },
            }
        )
    data: bytes = mapbox_vector_tile.encode(
        [{"name": "hazards", "features": features}],
        default_options={"quantize_bounds": bounds, "extents": EXTENT},
    )
    return data
