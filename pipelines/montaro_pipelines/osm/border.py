"""Romania's border from the PBF extract and the "does the trail start in Romania" test (#623).

The Geofabrik extract of Romania is cut with a margin, so it also holds a strip of the
neighbouring countries and the trails that start there. The border is the country relation
(`boundary=administrative`, `admin_level=2`) of Romania itself, read from the same extract.
The neighbours' relations are cut by the extract and are not assembled into areas, but the
relation is still picked by its ISO code or its name, never by "any level 2 area".

Data is from OpenStreetMap (© OpenStreetMap contributors, ODbL).
"""

from collections.abc import Mapping
from pathlib import Path

import osmium
import shapely
from shapely.geometry import MultiPolygon, Point
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from montaro_pipelines.osm.areas import _area_geometry

COUNTRY_ADMIN_LEVEL = "2"
ROMANIA_ISO = "RO"
ROMANIA_NAMES = frozenset({"România", "Romania"})


class RomaniaBorderMissing(RuntimeError):
    """The extract has no complete border of Romania: the import stops, nothing is written."""

    code = "romania_border_missing"

    def __init__(self) -> None:
        super().__init__(
            f"{self.code}: no complete boundary=administrative, admin_level=2 relation of "
            "Romania in the extract; use a Geofabrik extract that contains the whole country"
        )


def is_romania(tags: Mapping[str, str]) -> bool:
    """`True` for the level 2 administrative relation of Romania."""
    if tags.get("boundary") != "administrative" or tags.get("admin_level") != COUNTRY_ADMIN_LEVEL:
        return False
    if tags.get("ISO3166-1") == ROMANIA_ISO or tags.get("ISO3166-1:alpha2") == ROMANIA_ISO:
        return True
    return any(tags.get(key) in ROMANIA_NAMES for key in ("name", "name:en", "name:ro"))


def extract_romania_border(pbf_path: str | Path) -> BaseGeometry:
    """Union of the assembled Romania border areas; `RomaniaBorderMissing` if there is none."""
    entities = osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA
    processor = osmium.FileProcessor(Path(pbf_path), entities)
    found: list[MultiPolygon] = []
    for obj in processor.with_locations().with_areas():
        if not isinstance(obj, osmium.osm.Area) or obj.from_way():
            continue
        if not is_romania({tag.k: tag.v for tag in obj.tags}):
            continue
        geometry = _area_geometry(obj)
        if geometry is not None:
            found.append(geometry)
    if not found:
        raise RomaniaBorderMissing
    border = unary_union(found)
    shapely.prepare(border)
    return border


def starts_in_romania(border: BaseGeometry, start: tuple[float, float]) -> bool:
    """`True` when the start `(lon, lat)` is inside the border (a point on it counts as inside)."""
    return bool(border.covers(Point(start[0], start[1])))
