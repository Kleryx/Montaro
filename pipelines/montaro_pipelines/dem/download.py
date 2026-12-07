"""Download the Copernicus DEM tiles of a bounding box, resuming and caching in S3."""

import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.http import NetworkUnavailableError, with_retries
from montaro_pipelines.common.log import get_logger
from montaro_pipelines.dem.tiles import Tile

S3_PREFIX = "dem/"
CHUNK_BYTES = 1 << 20

log = get_logger("montaro.dem.download")


class DemDownloadError(Exception):
    pass


@dataclass
class DownloadSummary:
    downloaded: list[Path] = field(default_factory=list)
    reused: list[Path] = field(default_factory=list)
    #: Tiles the server does not have (open sea): skipped, not an error.
    missing: list[Tile] = field(default_factory=list)

    @property
    def paths(self) -> list[Path]:
        return sorted([*self.downloaded, *self.reused])


def _fetch(http: httpx.Client, tile: Tile, target: Path, sleep: Callable[[float], None]) -> bool:
    """Download one tile to `target`; `False` on 404."""
    partial = target.with_suffix(".tif.part")

    def attempt() -> bool:
        with http.stream("GET", tile.url) as response:
            if response.status_code == 404:
                return False
            response.raise_for_status()
            with partial.open("wb") as handle:
                for chunk in response.iter_bytes(CHUNK_BYTES):
                    handle.write(chunk)
        partial.replace(target)
        return True

    try:
        return with_retries(attempt, sleep=sleep)
    except NetworkUnavailableError as exc:
        raise DemDownloadError(f"nu pot descărca {tile.url}: {exc}") from exc
    except httpx.HTTPStatusError as exc:
        raise DemDownloadError(f"{tile.url}: HTTP {exc.response.status_code}") from exc
    finally:
        partial.unlink(missing_ok=True)


def download_tiles(
    tiles: Sequence[Tile],
    dest: Path,
    *,
    http: httpx.Client,
    s3_client: Any | None = None,
    bucket: str = "montaro-data",
    sleep: Callable[[float], None] = time.sleep,
) -> DownloadSummary:
    """Download `tiles` into `dest`. Existing files are reused; a 404 is logged and skipped."""
    dest.mkdir(parents=True, exist_ok=True)
    summary = DownloadSummary()
    for tile in tiles:
        target = dest / tile.filename
        if target.exists() and target.stat().st_size > 0:
            summary.reused.append(target)
            continue
        if not _fetch(http, tile, target, sleep):
            log.warning("dem.tile_missing", tile=tile.stem, url=tile.url)
            summary.missing.append(tile)
            continue
        summary.downloaded.append(target)
        if s3_client is not None:
            s3_store.upload_file(s3_client, bucket, f"{S3_PREFIX}{tile.filename}", target)
    return summary
