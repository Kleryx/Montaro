"""The `trailheads` and `pois` vector tile sources (issue #72).

Montaro keeps its data in MongoDB (ADR 0002), which Martin cannot read, so the tiles are built
here in Python and written to `trailheads.pmtiles` and `pois.pmtiles`; Martin serves each file
under its own name. The former SQL functions `tiles.trailheads` and `tiles.pois` became:

- `trailheads` (layer `trailheads`), zoom 6-16. Below zoom 10 the start points of active trails
  are grouped on a grid of 100 px cells (#626) (Web Mercator, 256 px tiles): each cell is one feature
  with `cluster=true`, `point_count` and the centroid of its points. From zoom 10 every start
  is a feature with `trail_id`, `slug`, `name`, `marking_shape`, `marking_color` and
  `cluster=false`. Unknown values are omitted.
- `pois` (layer `pois`), zoom 10-16, active POIs only, never grouped. Each has `id`,
  `category`, `rank`, and `name` / `ele_m` when known. The rank sets the first zoom: rank 1
  (peak of 2000 m or more, alpine hut, mountain rescue) from 10, rank 2 (other peaks, shelter,
  wilderness hut, spring, drinking water, viewpoint, via ferrata, couloir, gorge, weather
  station) from 12, rank 3 (the rest) from 14.
"""

import gzip
import math
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, BinaryIO

import mapbox_vector_tile  # type: ignore[import-untyped]
from pmtiles.tile import Compression, TileType, tileid_to_zxy, zxy_to_tileid
from pmtiles.writer import Writer
from pymongo.database import Database

from .trails import BUFFER, EXTENT, MAX_LAT, NoTilesError, lonlat_to_tile

TRAILHEADS_ID = "trailheads"
POIS_ID = "pois"
TRAILHEADS_MIN_ZOOM = 6
POIS_MIN_ZOOM = 10
MAX_ZOOM = 16
CLUSTER_BELOW_ZOOM = 10
CLUSTER_CELL_PX = 100
HIGH_PEAK_M = 2000

RANK_1 = frozenset({"alpine_hut", "mountain_rescue"})
RANK_2 = frozenset(
    {
        "shelter",
        "wilderness_hut",
        "spring",
        "drinking_water",
        "viewpoint",
        # #1078: rare and useful, so seen from zoom 12 (gorge names too).
        "via_ferrata",
        "couloir",
        "gorge",
        "weather_station",
    }
)
RANK_MIN_ZOOM = {1: 10, 2: 12, 3: 14}

EARTH_METERS = 40075016.686
Document = dict[str, Any]


@dataclass(frozen=True)
class Point:
    lon: float
    lat: float
    properties: Document = field(default_factory=dict)


def poi_rank(category: str, ele_m: float | None) -> int:
    if category == "peak":
        return 1 if ele_m is not None and ele_m >= HIGH_PEAK_M else 2
    if category in RANK_1:
        return 1
    return 2 if category in RANK_2 else 3


def _clean(values: Document) -> Document:
    return {k: v for k, v in values.items() if v is not None}


def _mercator(lon: float, lat: float) -> tuple[float, float]:
    lat = max(-MAX_LAT, min(MAX_LAT, lat))
    x = (lon + 180.0) / 360.0 * EARTH_METERS
    y = math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / (2 * math.pi) * EARTH_METERS
    return x, y


def cluster_points(points: list[Point], z: int) -> list[Point]:
    """Groups points on a 100 px grid at zoom `z`; one feature per occupied cell."""
    step = CLUSTER_CELL_PX * EARTH_METERS / (256 * (1 << z))
    cells: dict[tuple[int, int], list[Point]] = defaultdict(list)
    for point in points:
        mx, my = _mercator(point.lon, point.lat)
        cells[(math.floor(mx / step), math.floor(my / step))].append(point)
    out = []
    for key in sorted(cells):
        members = cells[key]
        out.append(
            Point(
                sum(p.lon for p in members) / len(members),
                sum(p.lat for p in members) / len(members),
                {"cluster": True, "point_count": len(members)},
            )
        )
    return out


class PointTiles:
    """Point features indexed by tile, for a zoom range, ready to be encoded as MVT."""

    def __init__(self, layer: str, min_zoom: int, features: dict[int, list[Point]]) -> None:
        self.layer = layer
        self.min_zoom = min_zoom
        self.max_zoom = MAX_ZOOM
        self.index: dict[tuple[int, int, int], list[Point]] = defaultdict(list)
        self.all_points = [p for pts in features.values() for p in pts]
        margin = BUFFER / EXTENT
        for z, points in features.items():
            n = 1 << z
            for point in points:
                fx, fy = _frac(point.lon, point.lat, z)
                for tx in range(math.floor(fx - margin), math.floor(fx + margin) + 1):
                    for ty in range(math.floor(fy - margin), math.floor(fy + margin) + 1):
                        if 0 <= tx < n and 0 <= ty < n:
                            self.index[(z, tx, ty)].append(point)

    @classmethod
    def trailheads(cls, starts: Iterable[Point]) -> "PointTiles":
        points = list(starts)
        features: dict[int, list[Point]] = {}
        for z in range(TRAILHEADS_MIN_ZOOM, MAX_ZOOM + 1):
            if z < CLUSTER_BELOW_ZOOM:
                features[z] = cluster_points(points, z)
            else:
                features[z] = [
                    Point(p.lon, p.lat, {**p.properties, "cluster": False}) for p in points
                ]
        return cls(TRAILHEADS_ID, TRAILHEADS_MIN_ZOOM, features)

    @classmethod
    def pois(cls, pois: Iterable[Point]) -> "PointTiles":
        points = list(pois)
        features = {
            z: [p for p in points if RANK_MIN_ZOOM[p.properties["rank"]] <= z]
            for z in range(POIS_MIN_ZOOM, MAX_ZOOM + 1)
        }
        return cls(POIS_ID, POIS_MIN_ZOOM, features)

    @classmethod
    def load_trailheads(cls, db: Database[Document]) -> "PointTiles":
        starts = []
        cursor = db.trails.find(
            {"status": "active", "start_point": {"$ne": None}},
            {"slug": 1, "name": 1, "marking": 1, "start_point": 1},
        ).sort("_id", 1)
        for doc in cursor:
            lon, lat = doc["start_point"]["coordinates"][:2]
            marking = doc.get("marking") or {}
            props = _clean(
                {
                    "trail_id": str(doc["_id"]),
                    "slug": doc.get("slug"),
                    "name": doc.get("name"),
                    "marking_shape": marking.get("shape") or "unknown",
                    "marking_color": marking.get("color") or "unknown",
                }
            )
            starts.append(Point(lon, lat, props))
        return cls.trailheads(starts)

    @classmethod
    def load_pois(cls, db: Database[Document]) -> "PointTiles":
        pois = []
        for doc in db.pois.find({"status": "active"}).sort("_id", 1):
            lon, lat = doc["geom"]["coordinates"][:2]
            ele = doc.get("ele_m")
            name = doc.get("name") or (doc.get("tags") or {}).get("name")
            props = _clean(
                {
                    "id": str(doc["_id"]),
                    "category": doc["category"],
                    "rank": poi_rank(doc["category"], ele),
                    "name": name,
                    "ele_m": ele,
                }
            )
            pois.append(Point(lon, lat, props))
        return cls.pois(pois)

    def tile(self, z: int, x: int, y: int) -> bytes:
        """The tile as an uncompressed MVT; `b""` when there is nothing to draw."""
        points = self.index.get((z, x, y))
        if not points:
            return b""
        features = []
        for point in points:
            fx, fy = _frac(point.lon, point.lat, z)
            geometry = {
                "type": "Point",
                "coordinates": [round((fx - x) * EXTENT), round((fy - y) * EXTENT)],
            }
            features.append({"geometry": geometry, "properties": point.properties})
        data: bytes = mapbox_vector_tile.encode(
            [{"name": self.layer, "features": features}],
            default_options={"extents": EXTENT, "y_coord_down": True},
        )
        return data

    def tile_ids(self) -> list[int]:
        return sorted(zxy_to_tileid(*key) for key in self.index)

    def bounds(self) -> tuple[float, float, float, float]:
        if not self.all_points:
            return (20.2, 43.6, 29.7, 48.3)  # Romania
        lons = [p.lon for p in self.all_points]
        lats = [p.lat for p in self.all_points]
        return min(lons), min(lats), max(lons), max(lats)


def _frac(lon: float, lat: float, z: int) -> tuple[float, float]:
    """Position in tile units at zoom z (x to the east, y to the south, not truncated)."""
    n = 1 << z
    lat = max(-MAX_LAT, min(MAX_LAT, lat))
    fx = (lon + 180.0) / 360.0 * n
    fy = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    return fx, fy


def iter_tiles(tiles: PointTiles) -> Iterator[tuple[int, bytes]]:
    for tile_id in tiles.tile_ids():
        data = tiles.tile(*tileid_to_zxy(tile_id))
        if data:
            yield tile_id, gzip.compress(data, mtime=0)


def write_pmtiles(tiles: PointTiles, out: BinaryIO | Path) -> int:
    """Writes every non-empty tile to a PMTiles archive; returns the number of tiles."""
    if isinstance(out, Path):
        # Written next to the target and renamed at the end, so Martin never reads half a file.
        partial = out.with_name(out.name + ".partial")
        try:
            with partial.open("wb") as f:
                count = write_pmtiles(tiles, f)
            partial.replace(out)
        finally:
            partial.unlink(missing_ok=True)
        return count
    writer = Writer(out)  # type: ignore[no-untyped-call]
    count = 0
    for tile_id, data in iter_tiles(tiles):
        writer.write_tile(tile_id, data)  # type: ignore[no-untyped-call]
        count += 1
    if count == 0:
        # An empty archive would make the map look as if there were nothing here.
        raise NoTilesError(f"nothing to draw; {tiles.layer}.pmtiles was not written")
    west, south, east, north = tiles.bounds()
    header = {
        "tile_type": TileType.MVT,
        "tile_compression": Compression.GZIP,
        "min_zoom": tiles.min_zoom,
        "max_zoom": tiles.max_zoom,
        "min_lon_e7": int(west * 1e7),
        "min_lat_e7": int(south * 1e7),
        "max_lon_e7": int(east * 1e7),
        "max_lat_e7": int(north * 1e7),
        "center_zoom": tiles.min_zoom,
        "center_lon_e7": int((west + east) / 2 * 1e7),
        "center_lat_e7": int((south + north) / 2 * 1e7),
    }
    metadata = {
        "name": tiles.layer,
        "attribution": "© OpenStreetMap contributors",
        "vector_layers": [
            {"id": tiles.layer, "minzoom": tiles.min_zoom, "maxzoom": tiles.max_zoom, "fields": {}}
        ],
    }
    writer.finalize(header, metadata)  # type: ignore[no-untyped-call]
    return count


__all__ = ["PointTiles", "Point", "cluster_points", "lonlat_to_tile", "poi_rank", "write_pmtiles"]
