"""Vector tiles of signal coverage (layer `signal_cells`), replacing `tiles.signal`.

Only cells with at least `MIN_USERS` distinct users are served, even if a smaller cell were
stored by mistake.
"""

from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
from pyproj import Transformer
from shapely.geometry import box, shape
from shapely.ops import transform

from montaro_api.core.db import Database
from montaro_api.modules.hazards.tiles import EXTENT, tile_bounds
from montaro_api.modules.signal_coverage.schema import SIGNAL_CELLS
from montaro_api.modules.signal_coverage.service import MIN_USERS

MIN_ZOOM = 8
MAX_ZOOM = 14
_to_mercator = Transformer.from_crs(4326, 3857, always_xy=True).transform
_to_lonlat = Transformer.from_crs(3857, 4326, always_xy=True).transform


async def build_tile(db: Database, z: int, x: int, y: int) -> bytes:
    west, south, east, north = bounds = tile_bounds(z, x, y)
    margin = (east - west) * 64 / EXTENT
    window = box(west - margin, south - margin, east + margin, north + margin)
    query: dict[str, Any] = {
        "users": {"$gte": MIN_USERS},
        "geom": {"$geoIntersects": {"$geometry": transform(_to_lonlat, window).__geo_interface__}},
    }
    features = []
    async for cell in db[SIGNAL_CELLS].find(query):
        geometry = transform(_to_mercator, shape(cell["geom"])).intersection(window)
        if geometry.is_empty or geometry.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        features.append(
            {
                "geometry": geometry.wkb,
                "properties": {
                    "h3": cell["_id"],
                    "has_data_share": cell["has_data_share"],
                    "samples": cell["samples"],
                    "users": cell["users"],
                },
            }
        )
    data: bytes = mapbox_vector_tile.encode(
        [{"name": "signal_cells", "features": features}],
        default_options={"quantize_bounds": bounds, "extents": EXTENT},
    )
    return data
