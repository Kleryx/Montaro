"""The `contours` vector tile source (issues #106, #590): contour lines from Copernicus DEM.

Montaro keeps its data in MongoDB (ADR 0002), which Martin cannot read, so the contours are built
here and written to `contours.pmtiles`; Martin serves that file as the `contours` source. Layer
`contours`, zoom 11-16, with `ele_m` and `index` (true when `ele_m` is a multiple of 100). Zoom
11-12 only has the index lines; from zoom 13 every line.

The build is long (many hours for Romania), so it runs in parallel and can be stopped and resumed
(#590). Everything is kept under `<tiles>/contours-work/`:

1. `lines/<dem tile>.pkl`: the lines of one DEM tile, from `gdal_contour -i 20` and simplified
   with a tolerance of 5 m. One process per DEM tile; a file that exists is not computed again.
2. `shards/<x>_<y>.bin`: every tile of one zoom-11 "shard" (the z11 tile and all its descendants
   down to z16), as `<tile id u64><length u32><gzip MVT>` records. One process per shard; each file
   is written to `.tmp` and renamed when complete, so a stop loses only the shards in progress.
3. At the end the shards are merged, in tile id order, into `contours.pmtiles.partial`, which is
   renamed over `contours.pmtiles` (Martin sees either the old or the new file, never half of one).

Stopping (Ctrl+C, `kill`) is safe at any moment; running the same command again continues. `kill
-STOP` / `kill -CONT` pause and resume the running processes without losing anything.
"""

import gzip
import json
import math
import multiprocessing
import os
import pickle
import shutil
import signal
import struct
import subprocess
import tempfile
import time
from collections import OrderedDict
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import FIRST_COMPLETED, Future, ProcessPoolExecutor, wait
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import shapely
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from shapely import STRtree, box
from shapely.geometry import LineString, MultiLineString

from .trails import BUFFER, EXTENT, SIMPLIFY_PX, NoTilesError, _projector, tile_bounds

SOURCE_ID = "contours"
OUTPUT_NAME = "contours.pmtiles"
WORK_DIR_NAME = "contours-work"
MIN_ZOOM = 11
MAX_ZOOM = 16
SHARD_ZOOM = MIN_ZOOM
INDEX_ONLY_BELOW_ZOOM = 13
INTERVAL_M = 20
INDEX_INTERVAL_M = 100
SIMPLIFY_M = 5.0
METERS_PER_DEGREE = 111_320.0
ATTRIBUTE = "ele_m"
ATTRIBUTION = "Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH"
#: Changes when the work files are no longer compatible; an old work dir is then discarded.
WORK_FORMAT = {
    "version": 2,
    "interval_m": INTERVAL_M,
    "simplify_m": SIMPLIFY_M,
    "min_zoom": MIN_ZOOM,
    "max_zoom": MAX_ZOOM,
    "shard_zoom": SHARD_ZOOM,
}
RECORD = struct.Struct("<QI")
#: DEM tiles whose lines each worker keeps in memory.
CELL_CACHE = 6
STOPPED = "oprit; munca terminată e păstrată, rulează din nou comanda pentru a continua"

Document = dict[str, Any]
Runner = Callable[[Sequence[str]], int]
Progress = Callable[[str], None]


class ContoursError(Exception):
    exit_code = 1


class NoDemError(ContoursError):
    exit_code = 2


class GdalError(ContoursError):
    exit_code = 3


class Interrupted(ContoursError):
    """Stopped by the user; the finished work is kept and the next run continues from it."""

    exit_code = 130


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
        return subprocess.run(  # noqa: S603
            command, check=False, stdout=subprocess.DEVNULL
        ).returncode
    except FileNotFoundError as exc:
        raise GdalError(f"{command[0]} nu e instalat (vezi imaginea pipeline)") from exc


def simplify_5m(geom: LineString) -> LineString:
    """Douglas-Peucker with a 5 m tolerance, measured on a local equirectangular projection."""
    if len(geom.coords) <= 2:
        return geom
    cos_lat = max(math.cos(math.radians(geom.centroid.y)), 0.01)
    tolerance = SIMPLIFY_M / METERS_PER_DEGREE
    scaled = shapely.transform(geom, lambda c: c * [cos_lat, 1.0])
    simple = scaled.simplify(tolerance)
    result = shapely.transform(simple, lambda c: c / [cos_lat, 1.0])
    return result if isinstance(result, LineString) and not result.is_empty else geom


def _simplify_many(geoms: np.ndarray) -> np.ndarray:
    """`simplify_5m` for a whole DEM tile at once (one latitude per DEM tile is precise enough)."""
    if len(geoms) == 0:
        return geoms
    _, south, _, north = shapely.total_bounds(geoms)
    cos_lat = max(math.cos(math.radians((south + north) / 2)), 0.01)
    scaled = shapely.transform(geoms, lambda c: c * [cos_lat, 1.0])
    simple = shapely.simplify(scaled, SIMPLIFY_M / METERS_PER_DEGREE)
    return shapely.transform(simple, lambda c: c / [cos_lat, 1.0])


def _read_geojsonseq_raw(path: Path) -> tuple[list[int], list[LineString]]:
    eles: list[int] = []
    geoms: list[LineString] = []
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
                if len(coords) >= 2:
                    eles.append(int(round(float(ele))))
                    geoms.append(LineString(coords))
    return eles, geoms


def read_geojsonseq(path: Path) -> Iterator[ContourLine]:
    """Lines from a GeoJSONSeq file; features without altitude or line geometry are skipped."""
    eles, geoms = _read_geojsonseq_raw(path)
    for ele, geom in zip(eles, geoms, strict=True):
        line = simplify_5m(geom)
        if len(line.coords) >= 2:
            yield ContourLine(ele, line)


def dem_files(dem_dir: Path) -> list[Path]:
    files = sorted(dem_dir.glob("*.tif"))
    if not files:
        raise NoDemError(f"niciun tile DEM în {dem_dir}: rulează `dem download`")
    return files


# --- Stage 1: lines per DEM tile -----------------------------------------------------------------


def _ignore_sigint() -> None:
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # the parent decides when to stop


def _cell_lines(source: Path, lines_dir: Path) -> tuple[str, int, list[float] | None]:
    """Runs `gdal_contour` for one DEM tile and stores its simplified lines; idempotent."""
    target = lines_dir / f"{source.stem}.pkl"
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=lines_dir) as tmp:
            output = Path(tmp) / f"{source.stem}.geojsonl"
            code = run_command(gdal_contour_command(source, output))
            if code != 0:
                raise GdalError(f"gdal_contour a ieșit cu codul {code} pentru {source.name}")
            eles, geoms = _read_geojsonseq_raw(output) if output.exists() else ([], [])
        simple = _simplify_many(np.array(geoms, dtype=object))
        if len(simple):
            keep = shapely.get_num_coordinates(simple) >= 2
            payload = {
                "ele": np.array(eles, dtype=np.int32)[keep],
                "wkb": shapely.to_wkb(simple[keep]),
            }
        else:
            payload = {"ele": np.array([], dtype=np.int32), "wkb": np.array([], dtype=object)}
        partial = target.with_suffix(".pkl.tmp")
        with partial.open("wb") as f:
            pickle.dump(payload, f, protocol=pickle.HIGHEST_PROTOCOL)
        partial.replace(target)
    return _cell_summary(target)


def _cell_summary(target: Path) -> tuple[str, int, list[float] | None]:
    with target.open("rb") as f:
        payload = pickle.load(f)  # noqa: S301 - our own work file
    count = len(payload["ele"])
    if count == 0:
        return target.stem, 0, None
    bounds = shapely.total_bounds(shapely.from_wkb(payload["wkb"]))
    return target.stem, count, [float(v) for v in bounds]


# --- Stage 2: tiles per shard --------------------------------------------------------------------

_worker: dict[str, Any] = {}


def _init_worker(work_dir: str, cells: dict[str, list[float]]) -> None:
    _ignore_sigint()
    _worker["work"] = Path(work_dir)
    _worker["cells"] = cells
    _worker["cache"] = OrderedDict()


def _load_cell(stem: str) -> tuple[np.ndarray, np.ndarray, STRtree]:
    cache: OrderedDict[str, Any] = _worker["cache"]
    if stem in cache:
        cache.move_to_end(stem)
        return cache[stem]  # type: ignore[no-any-return]
    with (_worker["work"] / "lines" / f"{stem}.pkl").open("rb") as f:
        payload = pickle.load(f)  # noqa: S301 - our own work file
    geoms = shapely.from_wkb(payload["wkb"])
    entry = (payload["ele"], geoms, STRtree(geoms))
    cache[stem] = entry
    while len(cache) > CELL_CACHE:
        cache.popitem(last=False)
    return entry


def _shard_lines(x: int, y: int) -> tuple[np.ndarray, np.ndarray]:
    west, south, east, north = tile_bounds(SHARD_ZOOM, x, y, buffer=BUFFER / EXTENT)
    area = box(west, south, east, north)
    eles: list[np.ndarray] = []
    geoms: list[np.ndarray] = []
    for stem, (w, s, e, n) in _worker["cells"].items():
        if w > east or e < west or s > north or n < south:
            continue
        cell_ele, cell_geoms, tree = _load_cell(stem)
        hits = tree.query(area)
        if len(hits):
            eles.append(cell_ele[hits])
            geoms.append(cell_geoms[hits])
    if not eles:
        return np.array([], dtype=np.int32), np.array([], dtype=object)
    ele = np.concatenate(eles)
    geom = np.concatenate(geoms)
    order = np.argsort(ele, kind="stable")
    return ele[order], geom[order]


def _encode_tile(z: int, x: int, y: int, ele: np.ndarray, geoms: np.ndarray) -> bytes:
    """The tile as an uncompressed MVT; `b""` when there is nothing to draw."""
    is_index = ele % INDEX_INTERVAL_M == 0
    if z < INDEX_ONLY_BELOW_ZOOM:
        ele, geoms, is_index = ele[is_index], geoms[is_index], is_index[is_index]
    if len(geoms) == 0:
        return b""
    projected = shapely.simplify(shapely.transform(geoms, _projector(z, x, y)), SIMPLIFY_PX)
    clipped = shapely.clip_by_rect(projected, -BUFFER, -BUFFER, EXTENT + BUFFER, EXTENT + BUFFER)
    features: list[Document] = []
    for geom, value, index in zip(clipped, ele, is_index, strict=True):
        if geom.is_empty or not isinstance(geom, LineString | MultiLineString):
            continue
        features.append(
            {"geometry": geom, "properties": {ATTRIBUTE: int(value), "index": bool(index)}}
        )
    if not features:
        return b""
    data: bytes = mapbox_vector_tile.encode(
        [{"name": SOURCE_ID, "features": features}],
        default_options={"extents": EXTENT, "y_coord_down": True},
    )
    return data


def _render_shard(x: int, y: int) -> tuple[int, int, int]:
    """Every tile of shard (x, y) into `shards/<x>_<y>.bin`; returns (x, y, tiles)."""
    target = _worker["work"] / "shards" / f"{x}_{y}.bin"
    ele, geoms = _shard_lines(x, y)
    count = 0
    partial = target.with_suffix(".bin.tmp")
    with partial.open("wb") as out:
        if len(geoms):
            tree = STRtree(geoms)
            stack = [(SHARD_ZOOM, x, y)]
            while stack:
                z, tx, ty = stack.pop()
                west, south, east, north = tile_bounds(z, tx, ty, buffer=BUFFER / EXTENT)
                hits = tree.query(box(west, south, east, north))
                if len(hits) == 0:
                    continue  # nothing here, nor in the children
                hits.sort()
                data = _encode_tile(z, tx, ty, ele[hits], geoms[hits])
                if data:
                    blob = gzip.compress(data, mtime=0)
                    out.write(RECORD.pack(zxy_to_tileid(z, tx, ty), len(blob)))
                    out.write(blob)
                    count += 1
                if z < MAX_ZOOM:
                    for dx in (0, 1):
                        for dy in (0, 1):
                            stack.append((z + 1, 2 * tx + dx, 2 * ty + dy))
    partial.replace(target)
    return x, y, count


def _shards_for(cells: dict[str, list[float]]) -> list[tuple[int, int]]:
    """Every z11 tile that touches a DEM tile with lines, grouped by DEM tile for cache locality."""
    n = 1 << SHARD_ZOOM

    def tx(lon: float) -> int:
        return min(n - 1, max(0, math.floor((lon + 180.0) / 360.0 * n)))

    def ty(lat: float) -> int:
        merc = math.asinh(math.tan(math.radians(lat)))
        return min(n - 1, max(0, math.floor((1.0 - merc / math.pi) / 2.0 * n)))

    seen: set[tuple[int, int]] = set()
    ordered: list[tuple[int, int]] = []
    for west, south, east, north in cells.values():
        for x in range(tx(west), tx(east) + 1):
            for y in range(ty(north), ty(south) + 1):
                if (x, y) not in seen:
                    seen.add((x, y))
                    ordered.append((x, y))
    return ordered


def _in_bbox(shard: tuple[int, int], bbox: tuple[float, float, float, float]) -> bool:
    west, south, east, north = tile_bounds(SHARD_ZOOM, *shard)
    b_west, b_south, b_east, b_north = bbox
    return west < b_east and east > b_west and south < b_north and north > b_south


# --- Stage 3: merge ------------------------------------------------------------------------------


def _merge(shard_files: list[Path], output: Path, bounds: list[float]) -> int:
    ids: list[np.ndarray] = []
    files: list[np.ndarray] = []
    offsets: list[np.ndarray] = []
    for number, path in enumerate(shard_files):
        raw = path.read_bytes()
        pos = 0
        tile_ids: list[int] = []
        starts: list[int] = []
        while pos < len(raw):
            tile_id, length = RECORD.unpack_from(raw, pos)
            tile_ids.append(tile_id)
            starts.append(pos)
            pos += RECORD.size + length
        ids.append(np.array(tile_ids, dtype=np.uint64))
        files.append(np.full(len(tile_ids), number, dtype=np.int32))
        offsets.append(np.array(starts, dtype=np.int64))
    all_ids = np.concatenate(ids) if ids else np.array([], dtype=np.uint64)
    if len(all_ids) == 0:
        raise NoTilesError("no contour to draw; contours.pmtiles was not written")
    all_files = np.concatenate(files)
    all_offsets = np.concatenate(offsets)
    order = np.argsort(all_ids, kind="stable")

    partial = output.with_name(output.name + ".partial")
    handles: OrderedDict[int, Any] = OrderedDict()
    try:
        with partial.open("wb") as f:
            writer = Writer(f)  # type: ignore[no-untyped-call]
            for i in order:
                number = int(all_files[i])
                handle = handles.get(number)
                if handle is None:
                    handle = shard_files[number].open("rb")
                    handles[number] = handle
                    if len(handles) > 64:
                        handles.popitem(last=False)[1].close()
                else:
                    handles.move_to_end(number)
                handle.seek(int(all_offsets[i]))
                tile_id, length = RECORD.unpack(handle.read(RECORD.size))
                writer.write_tile(tile_id, handle.read(length))  # type: ignore[no-untyped-call]
            west, south, east, north = bounds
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
        partial.replace(output)
    finally:
        for handle in handles.values():
            handle.close()
        partial.unlink(missing_ok=True)
    return len(all_ids)


# --- Orchestration -------------------------------------------------------------------------------


def _prepare_work_dir(work: Path, *, fresh: bool) -> None:
    marker = work / "format.json"
    if work.exists() and (
        fresh or not marker.exists() or json.loads(marker.read_text()) != WORK_FORMAT
    ):
        shutil.rmtree(work)
    (work / "lines").mkdir(parents=True, exist_ok=True)
    (work / "shards").mkdir(parents=True, exist_ok=True)
    marker.write_text(json.dumps(WORK_FORMAT))
    for leftover in [*work.glob("*/*.tmp"), *(work / "lines").glob("tmp*")]:
        if leftover.is_dir():
            shutil.rmtree(leftover, ignore_errors=True)
        else:
            leftover.unlink(missing_ok=True)


def _duration(seconds: float) -> str:
    minutes = int(seconds // 60)
    return f"{minutes // 60}h{minutes % 60:02d}m"


def _run_pool(
    jobs: list[Any],
    fn: Callable[..., Any],
    *,
    workers: int,
    on_done: Callable[[Any], None],
    initializer: Callable[..., None] = _ignore_sigint,
    initargs: tuple[Any, ...] = (),
) -> None:
    """Runs `fn(*job)` for every job; Ctrl+C / SIGTERM stop cleanly with `Interrupted`."""
    stop = {"flag": False}

    def request_stop(signum: int, frame: Any) -> None:
        stop["flag"] = True

    # Both handled explicitly: a process started in the background inherits SIGINT ignored.
    previous = {sig: signal.signal(sig, request_stop) for sig in (signal.SIGINT, signal.SIGTERM)}
    context = multiprocessing.get_context("spawn")
    pool = ProcessPoolExecutor(
        workers, mp_context=context, initializer=initializer, initargs=initargs
    )
    pending: set[Future[Any]] = set()
    queue = iter(jobs)
    interrupted = False
    try:
        while True:
            while not stop["flag"] and len(pending) < workers * 2:
                job = next(queue, None)
                if job is None:
                    break
                pending.add(pool.submit(fn, *job))
            if not pending:
                break
            done, pending = wait(pending, timeout=1.0, return_when=FIRST_COMPLETED)
            for future in done:
                on_done(future.result())
            if stop["flag"]:
                interrupted = True
                raise Interrupted(STOPPED)
        if stop["flag"]:
            interrupted = True
            raise Interrupted(STOPPED)
    except KeyboardInterrupt as exc:
        interrupted = True
        raise Interrupted(STOPPED) from exc
    finally:
        for future in pending:
            future.cancel()
        if interrupted:
            # Stop now: the unfinished shards only left `.tmp` files, removed on the next run.
            for process in list(getattr(pool, "_processes", {}).values()):
                process.terminate()
            pool.shutdown(wait=False, cancel_futures=True)
        else:
            pool.shutdown(wait=True, cancel_futures=True)
        for sig, handler in previous.items():
            signal.signal(sig, handler)


def build_contours(
    dem_dir: Path,
    output: Path,
    *,
    workers: int | None = None,
    fresh: bool = False,
    keep_work: bool = False,
    bbox: tuple[float, float, float, float] | None = None,
    progress: Progress | None = None,
) -> tuple[int, int]:
    """DEM tiles → `contours.pmtiles`, resumable; returns (lines, tiles).

    With `bbox` (west, south, east, north) only the shards of that area are rendered. The archive
    is always assembled from every finished shard, so coverage grows from one run to the next; the
    shards are deleted only once the whole country is done.
    """

    def say(message: str) -> None:
        if progress is not None:
            progress(message)

    files = dem_files(dem_dir)
    workers = max(1, workers or os.cpu_count() or 1)
    output.parent.mkdir(parents=True, exist_ok=True)
    work = output.parent / WORK_DIR_NAME
    _prepare_work_dir(work, fresh=fresh)

    # Stage 1: lines
    cells: dict[str, list[float]] = {}
    totals = {"lines": 0, "cells": 0}
    started = time.monotonic()
    already = sum(1 for source in files if (work / "lines" / f"{source.stem}.pkl").exists())
    say(f"Curbe: {already}/{len(files)} tile-uri DEM deja calculate; lucrez pe {workers} procese.")

    def on_cell(result: tuple[str, int, list[float] | None]) -> None:
        stem, count, bounds = result
        totals["lines"] += count
        totals["cells"] += 1
        if bounds is not None:
            cells[stem] = bounds
        say(f"Curbe: {totals['cells']}/{len(files)} tile-uri DEM ({stem}: {count} linii)")

    _run_pool(
        [(source, work / "lines") for source in files], _cell_lines, workers=workers,
        on_done=on_cell,
    )
    if not cells:
        raise NoTilesError(
            "gdal_contour nu a produs nicio curbă; contours.pmtiles a rămas neschimbat"
        )
    say(f"Curbe gata: {totals['lines']} linii, în {_duration(time.monotonic() - started)}.")

    # Stage 2: tiles, one shard per process
    all_shards = _shards_for(cells)
    shards = all_shards if bbox is None else [s for s in all_shards if _in_bbox(s, bbox)]
    shard_dir = work / "shards"
    todo = [s for s in shards if not (shard_dir / f"{s[0]}_{s[1]}.bin").exists()]
    area = "" if bbox is None else " în zona cerută"
    say(
        f"Tile-uri{area}: {len(shards) - len(todo)}/{len(shards)} bucăți deja gata, "
        f"{len(todo)} rămase."
    )
    started = time.monotonic()
    state = {"done": 0, "last": 0.0}

    def on_shard(result: tuple[int, int, int]) -> None:
        state["done"] += 1
        now = time.monotonic()
        if now - state["last"] < 30 and state["done"] != len(todo):
            return
        state["last"] = now
        elapsed = now - started
        left = elapsed / state["done"] * (len(todo) - state["done"])
        total_done = len(shards) - len(todo) + int(state["done"])
        say(
            f"Tile-uri: {total_done}/{len(shards)} bucăți "
            f"({100 * total_done / len(shards):.1f}%), trecut {_duration(elapsed)}, "
            f"rămas ~{_duration(left)}"
        )

    _run_pool(
        todo, _render_shard, workers=workers, on_done=on_shard,
        initializer=_init_worker, initargs=(str(work), cells),
    )

    # Stage 3: one archive
    finished = sorted(shard_dir.glob("*.bin"))
    say(f"Asamblez contours.pmtiles din {len(finished)}/{len(all_shards)} bucăți ale țării…")
    boxes = list(cells.values())
    bounds = [
        min(b[0] for b in boxes),
        min(b[1] for b in boxes),
        max(b[2] for b in boxes),
        max(b[3] for b in boxes),
    ]
    count = _merge(finished, output, bounds)
    if not keep_work and len(finished) >= len(all_shards):
        shutil.rmtree(shard_dir, ignore_errors=True)
    return totals["lines"], count


__all__ = [
    "ContourLine",
    "ContoursError",
    "Interrupted",
    "build_contours",
    "gdal_contour_command",
]
