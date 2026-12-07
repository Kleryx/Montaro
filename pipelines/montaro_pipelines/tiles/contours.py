"""The `contours` vector tile source (issue #106): contour lines from Copernicus DEM.

Montaro keeps its data in MongoDB (ADR 0002), which Martin cannot read, so the contours are built
here and written to `contours.pmtiles`; Martin serves that file as the `contours` source. The
former SQL objects became:

- table `contours(ele_m, geom)` with a GiST index: the lines live in memory (`ContourTiles`,
  with an STRtree) while the archive is built;
- atomic "new table + rename": the archive is written to `contours.pmtiles.partial` and renamed
  over the old file at the end, so Martin (and any open reader) sees either the old or the new
  file, never an empty or half-written one;
- function `tiles.contours(z, x, y)`: `ContourTiles.tile`. Layer `contours`, zoom 11-16, with
  `ele_m` and `index` (true when `ele_m` is a multiple of 100). Zoom 11-12 only has the index
  lines; from zoom 13 every line.

Lines come from `gdal_contour -i 20 -a ele_m -f GeoJSONSeq` run once per DEM tile, and are
simplified with a tolerance of 5 m.
"""

import gzip
import json
import math
import subprocess
import tempfile
from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, BinaryIO

import mapbox_vector_tile  # type: ignore[import-untyped]
import shapely
from pmtiles.tile import Compression, TileType, tileid_to_zxy, zxy_to_tileid
from pmtiles.writer import Writer
from shapely import STRtree, box, clip_by_rect
from shapely.geometry import LineString, MultiLineString

from .trails import BUFFER, EXTENT, SIMPLIFY_PX, NoTilesError, _projector, tile_bounds

SOURCE_ID = "contours"
OUTPUT_NAME = "contours.pmtiles"
MIN_ZOOM = 11
MAX_ZOOM = 16
INDEX_ONLY_BELOW_ZOOM = 13
INTERVAL_M = 20
INDEX_INTERVAL_M = 100
SIMPLIFY_M = 5.0
METERS_PER_DEGREE = 111_320.0
ATTRIBUTE = "ele_m"
ATTRIBUTION = "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH"

Document = dict[str, Any]
Runner = Callable[[Sequence[str]], int]


class ContoursError(Exception):
    exit_code = 1


class NoDemError(ContoursError):
    exit_code = 2


class GdalError(ContoursError):
    exit_code = 3


@dataclass(frozen=True)
class ContourLine:
    ele_m: int
    geom: LineString

    @property
    def is_index(self) -> bool:
        return self.ele_m % INDEX_INTERVAL_M == 0


def gdal_contour_command(source: Path, output: Path) -> list[str]:
    return [
        "gdal_contour",
        "-i",
        str(INTERVAL_M),
        "-a",
        ATTRIBUTE,
        "-f",
        "GeoJSONSeq",
        str(source),
        str(output),
    ]


def run_command(command: Sequence[str]) -> int:
    try:
        return subprocess.run(command, check=False).returncode  # noqa: S603
    except FileNotFoundError as exc:
        raise GdalError(f"{command[0]} nu e instalat (vezi imaginea pipeline)") from exc


def simplify_5m(geom: LineString) -> LineString:
    """Douglas-Peucker with a 5 m tolerance, measured on a local equirectangular projection."""
    if len(geom.coords) <= 2:
        return geom
    cos_lat = max(math.cos(math.radians(geom.centroid.y)), 0.01)
    tolerance = SIMPLIFY_M / METERS_PER_DEGREE
    # Scale longitude so that one unit is the same distance in both axes, then undo it.
    scaled = shapely.transform(geom, lambda c: c * [cos_lat, 1.0])
    simple = scaled.simplify(tolerance)
    result = shapely.transform(simple, lambda c: c / [cos_lat, 1.0])
    return result if isinstance(result, LineString) and not result.is_empty else geom


def read_geojsonseq(path: Path) -> Iterator[ContourLine]:
    """Lines from a GeoJSONSeq file; features without altitude or line geometry are skipped."""
    with path.open(encoding="utf-8") as handle:
        for raw in handle:
            text = raw.strip().lstrip("\x1e").strip()
            if not text:
                continue
            feature = json.loads(text)
            ele = (feature.get("properties") or {}).get(ATTRIBUTE)
            geometry = feature.get("geometry") or {}
            if ele is None:
                continue
            if geometry.get("type") == "LineString":
                parts = [geometry["coordinates"]]
            elif geometry.get("type") == "MultiLineString":
                parts = geometry["coordinates"]
            else:
                continue
            for coords in parts:
                if len(coords) < 2:
                    continue
                line = simplify_5m(LineString(coords))
                if len(line.coords) >= 2:
                    yield ContourLine(int(round(float(ele))), line)


def dem_files(dem_dir: Path) -> list[Path]:
    files = sorted(dem_dir.glob("*.tif"))
    if not files:
        raise NoDemError(f"niciun tile DEM în {dem_dir}: rulează `dem download`")
    return files


def load_contours(
    dem_dir: Path, *, runner: Runner | None = None, workdir: Path | None = None
) -> list[ContourLine]:
    """Runs `gdal_contour` for every DEM tile and reads the lines back."""
    files = dem_files(dem_dir)
    run = runner or run_command
    lines: list[ContourLine] = []
    with tempfile.TemporaryDirectory(dir=workdir) as tmp:
        for source in files:
            output = Path(tmp) / f"{source.stem}.geojsonl"
            code = run(gdal_contour_command(source, output))
            if code != 0:
                raise GdalError(f"gdal_contour a ieșit cu codul {code} pentru {source.name}")
            if output.exists():
                lines.extend(read_geojsonseq(output))
                output.unlink()
    return lines


class ContourTiles:
    """Contour lines with a spatial index for tile queries."""

    def __init__(self, lines: Iterable[ContourLine]) -> None:
        self.lines = sorted(lines, key=lambda line: (line.ele_m, line.geom.wkb))
        self.tree = STRtree([line.geom for line in self.lines])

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
        features: list[Document] = []
        for index in sorted(hits):
            line = self.lines[index]
            if z < INDEX_ONLY_BELOW_ZOOM and not line.is_index:
                continue
            geom = clip_by_rect(shapely.transform(line.geom, project).simplify(SIMPLIFY_PX), *clip)
            if geom.is_empty or not isinstance(geom, LineString | MultiLineString):
                continue
            features.append(
                {"geometry": geom, "properties": {ATTRIBUTE: line.ele_m, "index": line.is_index}}
            )
        if not features:
            return b""
        data: bytes = mapbox_vector_tile.encode(
            [{"name": SOURCE_ID, "features": features}],
            default_options={"extents": EXTENT, "y_coord_down": True},
        )
        return data

    def tile_ids(self) -> list[int]:
        """PMTiles ids of the tiles each line passes through (sampled every quarter tile)."""
        ids: set[int] = set()
        for line in self.lines:
            for z in range(MIN_ZOOM, MAX_ZOOM + 1):
                n = 1 << z
                coords = [_frac(lon, lat, z) for lon, lat in line.geom.coords]
                for (x0, y0), (x1, y1) in zip(coords, coords[1:], strict=False):
                    steps = max(1, math.ceil(max(abs(x1 - x0), abs(y1 - y0)) * 4))
                    for i in range(steps + 1):
                        t = i / steps
                        tx = math.floor(x0 + (x1 - x0) * t)
                        ty = math.floor(y0 + (y1 - y0) * t)
                        if 0 <= tx < n and 0 <= ty < n:
                            ids.add(zxy_to_tileid(z, tx, ty))
        return sorted(ids)

    def bounds(self) -> tuple[float, float, float, float]:
        if not self.lines:
            return (20.2, 43.6, 29.7, 48.3)  # Romania
        boxes = [line.geom.bounds for line in self.lines]
        return (
            min(b[0] for b in boxes),
            min(b[1] for b in boxes),
            max(b[2] for b in boxes),
            max(b[3] for b in boxes),
        )


def _frac(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 1 << z
    lat = max(-85.05112878, min(85.05112878, lat))
    return (
        (lon + 180.0) / 360.0 * n,
        (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n,
    )


def iter_tiles(tiles: ContourTiles) -> Iterator[tuple[int, bytes]]:
    for tile_id in tiles.tile_ids():
        data = tiles.tile(*tileid_to_zxy(tile_id))
        if data:
            yield tile_id, gzip.compress(data, mtime=0)


def write_pmtiles(
    tiles: ContourTiles, out: BinaryIO | Path, *, on_tile: Callable[[], None] | None = None
) -> int:
    """Writes every non-empty tile; returns the number of tiles.

    For a path the archive is written to `<name>.partial` and renamed over `out` at the end
    (the "new table + rename" of the former SQL import). If nothing can be drawn the old file
    is kept and `NoTilesError` is raised.
    """
    if isinstance(out, Path):
        partial = out.with_name(out.name + ".partial")
        try:
            with partial.open("wb") as f:
                count = write_pmtiles(tiles, f, on_tile=on_tile)
            partial.replace(out)
        finally:
            partial.unlink(missing_ok=True)
        return count
    writer = Writer(out)  # type: ignore[no-untyped-call]
    count = 0
    for tile_id, data in iter_tiles(tiles):
        writer.write_tile(tile_id, data)  # type: ignore[no-untyped-call]
        count += 1
        if on_tile is not None:
            on_tile()
    if count == 0:
        raise NoTilesError("no contour to draw; contours.pmtiles was not written")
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
        "attribution": ATTRIBUTION,
        "vector_layers": [
            {
                "id": SOURCE_ID,
                "minzoom": MIN_ZOOM,
                "maxzoom": MAX_ZOOM,
                "fields": {ATTRIBUTE: "Number", "index": "Boolean"},
            }
        ],
    }
    writer.finalize(header, metadata)  # type: ignore[no-untyped-call]
    return count


def build_contours(
    dem_dir: Path,
    output: Path,
    *,
    runner: Runner | None = None,
    on_tile: Callable[[], None] | None = None,
) -> tuple[int, int]:
    """DEM tiles → `contours.pmtiles`; returns (lines, tiles)."""
    lines = load_contours(dem_dir, runner=runner)
    if not lines:
        raise NoTilesError(
            "gdal_contour nu a produs nicio curbă; contours.pmtiles a rămas neschimbat"
        )
    output.parent.mkdir(parents=True, exist_ok=True)
    count = write_pmtiles(ContourTiles(lines), output, on_tile=on_tile)
    return len(lines), count


__all__ = [
    "ContourLine",
    "ContourTiles",
    "ContoursError",
    "build_contours",
    "gdal_contour_command",
    "write_pmtiles",
]
