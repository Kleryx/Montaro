"""The `trails` vector tile source: layers `trail_lines` and `trail_ways`.

Montaro keeps its data in MongoDB (ADR 0002), which Martin cannot read, so the tiles are built
here in Python and written to `trails.pmtiles`; Martin serves that file as the `trails` source.

Contract (issue #36):

- `trail_lines`, zoom 7-16: one feature per (OSM way, trail) pair, with `trail_id`, `slug`,
  `name`, `activity`, `marking_shape`, `marking_color`, `offset_index` (0..n-1),
  `offset_count` (n >= 1), `sac_scale` (omitted when unknown) and `role` (`main` or
  `alternative`). On each way the trails are ordered by marking shape, then colour, then id,
  so trails sharing a path are drawn side by side in a stable order.
- `trail_ways`, zoom 12-16: one feature per way, with `way_id`, `highway`, `sac_scale`,
  `trail_visibility`, `surface` and `routes_count`; unknown values are omitted.
- Only trails with `status = "active"`. Below zoom 7 a tile is empty.
- Geometries are projected to Web Mercator tile coordinates (extent 4096), simplified with a
  tolerance of 0.5 px at the tile's zoom and clipped with a 64 px buffer.
"""

import gzip
import math
import uuid
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, BinaryIO, cast

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import shapely
from pmtiles.tile import Compression, TileType, tileid_to_zxy, zxy_to_tileid
from pmtiles.writer import Writer
from pymongo.database import Database
from shapely import STRtree, box, clip_by_rect
from shapely.geometry import LineString, shape

SOURCE_ID = "trails"
MIN_ZOOM = 7
MAX_ZOOM = 16
WAYS_MIN_ZOOM = 12
EXTENT = 4096
BUFFER = 64
SIMPLIFY_PX = 0.5
MAX_LAT = 85.05112878

SHAPE_ORDER = ("stripe", "cross", "triangle", "dot")
COLOR_ORDER = ("red", "blue", "yellow")
# Members whose role describes the trail itself; anything else is a side branch.
MAIN_ROLES = frozenset({"", "main", "forward", "backward"})
WAY_PROPERTIES = ("highway", "sac_scale", "trail_visibility", "surface")

Document = dict[str, Any]


class NoTilesError(Exception):
    """There is nothing to write: no active trail has a way with geometry."""


def _shape_rank(value: str | None) -> int:
    return SHAPE_ORDER.index(value) if value in SHAPE_ORDER else len(SHAPE_ORDER)


def _color_rank(value: str | None) -> int:
    if value in COLOR_ORDER:
        return COLOR_ORDER.index(value)
    return len(COLOR_ORDER) if value else len(COLOR_ORDER) + 1  # "other", then unknown


def offset_sort_key(line: "TrailLine") -> tuple[int, int, str]:
    return (_shape_rank(line.marking_shape), _color_rank(line.marking_color), line.trail_id)


@dataclass
class TrailLine:
    way_id: int
    trail_id: str
    properties: Document
    marking_shape: str | None
    marking_color: str | None
    offset_index: int = 0
    offset_count: int = 1
    #: Only the part of the way a composed trail walks (an approved summit ascent).
    geom: LineString | None = None


@dataclass
class Way:
    way_id: int
    geom: LineString
    properties: Document
    lines: list[TrailLine] = field(default_factory=list)


def _clean(values: Document) -> Document:
    """MVT has no null: an unknown value is left out of the feature."""
    return {k: v for k, v in values.items() if v is not None}


class TrailTiles:
    """Active trails and their ways, loaded once, with a spatial index for tile queries."""

    def __init__(self, ways: list[Way]) -> None:
        self.ways = ways
        self.tree = STRtree([way.geom for way in ways])

    @classmethod
    def load(cls, db: Database[Document]) -> "TrailTiles":
        trails = {
            doc["_id"]: doc
            for doc in db.trails.find(
                {"status": "active"},
                {"slug": 1, "name": 1, "activity": 1, "marking": 1, "sac_scale_max": 1, "tags.mtb_scale_max": 1, "tags.winter": 1, "tags.piste:difficulty": 1},
            )
        }
        # Trails composed of marked trails walk only part of their first and last way.
        composed = {
            doc["_id"]: (doc.get("composed_of") or [], {_key(c) for c in doc["geom"]["coordinates"][0]})
            for doc in db.trails.find(
                {"status": "active", "composed_of": {"$exists": True}}, {"geom": 1, "composed_of": 1}
            )
        }
        lines_by_way: dict[int, dict[str, TrailLine]] = defaultdict(dict)
        members = db.trail_way_members.find(
            {"trail_id": {"$in": list(trails)}}, {"trail_id": 1, "way_id": 1, "role": 1}
        )
        for member in members:
            trail = trails[member["trail_id"]]
            trail_id = str(trail["_id"])
            role = "main" if (member.get("role") or "") in MAIN_ROLES else "alternative"
            existing = lines_by_way[member["way_id"]].get(trail_id)
            if existing is not None:
                # A trail listing the same way twice is drawn once; a main role wins.
                if role == "main":
                    existing.properties["role"] = "main"
                continue
            marking = trail.get("marking") or {}
            line = TrailLine(
                way_id=member["way_id"],
                trail_id=trail_id,
                marking_shape=marking.get("shape"),
                marking_color=marking.get("color"),
                properties=_clean(
                    {
                        "trail_id": trail_id,
                        "slug": trail["slug"],
                        "name": trail.get("name"),
                        "activity": trail["activity"],
                        "marking_shape": marking.get("shape") or "unknown",
                        "marking_color": marking.get("color") or "unknown",
                        "sac_scale": trail.get("sac_scale_max"),
                        "mtb_scale_max": (trail.get("tags") or {}).get("mtb_scale_max"),
                        "winter": (trail.get("tags") or {}).get("winter"),
                        "piste_difficulty": (trail.get("tags") or {}).get("piste:difficulty"),
                        "role": role,
                    }
                ),
            )
            lines_by_way[member["way_id"]][trail_id] = line

        _take_leg_markings(lines_by_way, composed)
        ways = []
        for doc in db.trail_ways.find({"_id": {"$in": list(lines_by_way)}}):
            way_geom = cast(LineString, shape(doc["geom"]))
            for line in lines_by_way[doc["_id"]].values():
                if (entry := composed.get(uuid.UUID(line.trail_id))) is not None:
                    walked = [c for c in way_geom.coords if _key(c) in entry[1]]
                    if len(walked) >= 2:
                        line.geom = LineString(walked)
            lines = sorted(lines_by_way[doc["_id"]].values(), key=offset_sort_key)
            for index, line in enumerate(lines):
                line.offset_index = index
                line.offset_count = len(lines)
            properties = _clean({"way_id": doc["_id"], **{k: doc.get(k) for k in WAY_PROPERTIES}})
            properties["routes_count"] = len(lines)
            ways.append(Way(doc["_id"], way_geom, properties, lines))
        ways.sort(key=lambda way: way.way_id)
        return cls(ways)

    def tile(self, z: int, x: int, y: int) -> bytes:
        """The tile as an uncompressed MVT; `b""` when there is nothing to draw."""
        if z < MIN_ZOOM or z > MAX_ZOOM:
            return b""
        west, south, east, north = tile_bounds(z, x, y, buffer=BUFFER / EXTENT)
        hits = self.tree.query(box(west, south, east, north))
        if len(hits) == 0:
            return b""
        project = _projector(z, x, y)
        clip = (-BUFFER, -BUFFER, EXTENT + BUFFER, EXTENT + BUFFER)
        lines: list[Document] = []
        ways: list[Document] = []
        for index in sorted(hits):
            way = self.ways[index]
            geom = clip_by_rect(shapely.transform(way.geom, project).simplify(SIMPLIFY_PX), *clip)
            if geom.is_empty:
                continue
            for line in way.lines:
                line_geom = geom
                if line.geom is not None:
                    line_geom = clip_by_rect(
                        shapely.transform(line.geom, project).simplify(SIMPLIFY_PX), *clip
                    )
                    if line_geom.is_empty:
                        continue
                properties = {
                    **line.properties,
                    "offset_index": line.offset_index,
                    "offset_count": line.offset_count,
                }
                lines.append({"geometry": line_geom, "properties": properties})
            if z >= WAYS_MIN_ZOOM:
                ways.append({"geometry": geom, "properties": dict(way.properties)})
        layers = []
        if lines:
            layers.append({"name": "trail_lines", "features": lines})
        if ways:
            layers.append({"name": "trail_ways", "features": ways})
        if not layers:
            return b""
        data: bytes = mapbox_vector_tile.encode(
            layers, default_options={"extents": EXTENT, "y_coord_down": True}
        )
        return data

    def tile_ids(self, min_zoom: int = MIN_ZOOM, max_zoom: int = MAX_ZOOM) -> list[int]:
        """PMTiles ids of every tile a way's bounding box touches, in ascending order."""
        ids: set[int] = set()
        for way in self.ways:
            west, south, east, north = way.geom.bounds
            for z in range(max(min_zoom, MIN_ZOOM), min(max_zoom, MAX_ZOOM) + 1):
                x0, y0 = lonlat_to_tile(west, north, z)
                x1, y1 = lonlat_to_tile(east, south, z)
                for tx in range(x0, x1 + 1):
                    for ty in range(y0, y1 + 1):
                        ids.add(zxy_to_tileid(z, tx, ty))
        return sorted(ids)

    def bounds(self) -> tuple[float, float, float, float]:
        if not self.ways:
            return (20.2, 43.6, 29.7, 48.3)  # Romania
        boxes = [way.geom.bounds for way in self.ways]
        return (
            min(b[0] for b in boxes),
            min(b[1] for b in boxes),
            max(b[2] for b in boxes),
            max(b[3] for b in boxes),
        )


def _key(coord: Any) -> tuple[float, float]:
    return (round(float(coord[0]), 7), round(float(coord[1]), 7))


def _take_leg_markings(
    lines_by_way: dict[int, dict[str, TrailLine]],
    composed: dict[uuid.UUID, tuple[list[uuid.UUID], set[tuple[float, float]]]],
) -> None:
    """On each way a composed trail is drawn with the marking of the marked trail it follows there."""
    for lines in lines_by_way.values():
        for trail_id, line in lines.items():
            entry = composed.get(uuid.UUID(trail_id))
            if entry is None:
                continue
            leg = next((lines[str(t)] for t in entry[0] if str(t) in lines), None)
            if leg is None:
                continue
            line.marking_shape, line.marking_color = leg.marking_shape, leg.marking_color
            line.properties["marking_shape"] = leg.properties.get("marking_shape", "unknown")
            line.properties["marking_color"] = leg.properties.get("marking_color", "unknown")


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 1 << z
    lat = max(-MAX_LAT, min(MAX_LAT, lat))
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return min(max(x, 0), n - 1), min(max(y, 0), n - 1)


def tile_bounds(z: int, x: int, y: int, buffer: float = 0.0) -> tuple[float, float, float, float]:
    """(west, south, east, north) in degrees; `buffer` is a fraction of the tile size."""
    n = 1 << z

    def lon(tx: float) -> float:
        return tx / n * 360.0 - 180.0

    def lat(ty: float) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ty / n))))

    return lon(x - buffer), lat(y + 1 + buffer), lon(x + 1 + buffer), lat(y - buffer)


def _projector(z: int, x: int, y: int) -> Any:
    """lon/lat → pixel coordinates inside tile (z, x, y), y pointing down."""
    n = 1 << z

    def project(coords: Any) -> Any:
        lons = coords[:, 0]
        lats = np.clip(coords[:, 1], -MAX_LAT, MAX_LAT)
        px = ((lons + 180.0) / 360.0 * n - x) * EXTENT
        merc = np.arcsinh(np.tan(np.radians(lats)))
        py = ((1.0 - merc / math.pi) / 2.0 * n - y) * EXTENT
        return np.column_stack((px, py))

    return project


def iter_tiles(tiles: TrailTiles, tile_ids: Iterable[int]) -> Iterator[tuple[int, bytes]]:
    for tile_id in tile_ids:
        data = tiles.tile(*tileid_to_zxy(tile_id))
        if data:
            yield tile_id, gzip.compress(data, mtime=0)


def write_pmtiles(tiles: TrailTiles, out: BinaryIO | Path) -> int:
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
    for tile_id, data in iter_tiles(tiles, tiles.tile_ids()):
        writer.write_tile(tile_id, data)  # type: ignore[no-untyped-call]
        count += 1
    if count == 0:
        # An empty archive would make the map look as if there were no trails.
        raise NoTilesError("no active trail to draw; trails.pmtiles was not written")
    west, south, east, north = tiles.bounds()
    header = {
        "tile_type": TileType.MVT,
        "tile_compression": Compression.GZIP,
        "min_zoom": MIN_ZOOM,
        "max_zoom": MAX_ZOOM,
        "min_lon_e7": int(west * 1e7),
        "min_lat_e7": int(south * 1e7),
        "max_lon_e7": int(east * 1e7),
        "max_lat_e7": int(north * 1e7),
        "center_zoom": MIN_ZOOM,
        "center_lon_e7": int((west + east) / 2 * 1e7),
        "center_lat_e7": int((south + north) / 2 * 1e7),
    }
    metadata = {
        "name": SOURCE_ID,
        "attribution": "© OpenStreetMap contributors",
        "vector_layers": [
            {"id": "trail_lines", "minzoom": MIN_ZOOM, "maxzoom": MAX_ZOOM, "fields": {}},
            {"id": "trail_ways", "minzoom": WAYS_MIN_ZOOM, "maxzoom": MAX_ZOOM, "fields": {}},
        ],
    }
    writer.finalize(header, metadata)  # type: ignore[no-untyped-call]
    return count
