"""Download the Romania OSM extract (PBF) from Geofabrik, with S3 as a shared cache.

Overpass is never used: only the published PBF extract and its `.md5` file.
"""

import hashlib
import json
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

import httpx

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.http import NetworkUnavailableError, with_retries
from montaro_pipelines.common.log import get_logger

DEFAULT_URL = "https://download.geofabrik.de/europe/romania-latest.osm.pbf"
S3_PREFIX = "osm/"
CHUNK_BYTES = 1 << 20

log = get_logger("montaro.osm.download")


class DownloadError(Exception):
    exit_code = 1


class ChecksumMismatchError(DownloadError):
    exit_code = 2


class SourceNotFoundError(DownloadError):
    exit_code = 3


class SourceUnreachableError(DownloadError):
    exit_code = 4


@dataclass(frozen=True)
class DownloadResult:
    path: Path
    metadata_path: Path
    md5: str
    source: str  # "local", "s3" or "geofabrik"


def file_md5(path: Path) -> str:
    digest = hashlib.md5(usedforsecurity=False)
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(CHUNK_BYTES), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _today() -> date:
    return datetime.now(UTC).date()


def _fresh_local(dest: Path, today: date) -> DownloadResult | None:
    """A complete download fetched today, so no request is needed."""
    for meta_path in sorted(dest.glob("romania-*.json"), reverse=True):
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        pbf = meta_path.with_suffix(".osm.pbf")
        if (
            meta.get("fetched_on") == today.isoformat()
            and pbf.exists()
            and pbf.stat().st_size == meta.get("size_bytes")
        ):
            return DownloadResult(pbf, meta_path, meta["md5"], "local")
    return None


def _from_s3(
    client: Any, bucket: str, dest: Path, match: Callable[[dict[str, Any]], bool]
) -> DownloadResult | None:
    for key in sorted(s3_store.list_keys(client, bucket, S3_PREFIX), reverse=True):
        if not key.endswith(".json"):
            continue
        meta = json.loads(s3_store.read_text(client, bucket, key))
        if not match(meta):
            continue
        name = Path(key).name
        meta_path = dest / name
        pbf = meta_path.with_suffix(".osm.pbf")
        s3_store.download_file(client, bucket, key.removesuffix(".json") + ".osm.pbf", pbf)
        if file_md5(pbf) != meta["md5"]:
            pbf.unlink(missing_ok=True)
            continue
        meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
        return DownloadResult(pbf, meta_path, meta["md5"], "s3")
    return None


def _call(action: Callable[[], httpx.Response], sleep: Callable[[float], None]) -> httpx.Response:
    try:
        return with_retries(action, sleep=sleep)
    except NetworkUnavailableError as exc:
        raise SourceUnreachableError(str(exc)) from exc
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise SourceNotFoundError(str(exc.request.url)) from exc
        raise DownloadError(str(exc)) from exc


def _fetch_md5(http: httpx.Client, url: str, sleep: Callable[[float], None]) -> str:
    def get() -> httpx.Response:
        response = http.get(f"{url}.md5")
        response.raise_for_status()
        return response

    return _call(get, sleep).text.split()[0].lower()


def _download_to(
    http: httpx.Client, url: str, part: Path, sleep: Callable[[float], None]
) -> str | None:
    """Download into `part`, resuming with Range; returns the Last-Modified header."""
    last_modified: list[str | None] = [None]

    def attempt() -> httpx.Response:
        offset = part.stat().st_size if part.exists() else 0
        headers = {"Range": f"bytes={offset}-"} if offset else {}
        with http.stream("GET", url, headers=headers) as response:
            if response.status_code == 416 and offset:
                return response  # already complete
            response.raise_for_status()
            last_modified[0] = response.headers.get("Last-Modified") or last_modified[0]
            mode = "ab" if response.status_code == 206 else "wb"
            with part.open(mode) as handle:
                for chunk in response.iter_bytes(CHUNK_BYTES):
                    handle.write(chunk)
            return response

    _call(attempt, sleep)
    return last_modified[0]


def download(
    url: str = DEFAULT_URL,
    dest: Path = Path("data/osm"),
    *,
    http: httpx.Client,
    s3_client: Any | None = None,
    bucket: str = "montaro-data",
    sleep: Callable[[float], None] = time.sleep,
    today: date | None = None,
) -> DownloadResult:
    dest.mkdir(parents=True, exist_ok=True)
    day = today or _today()

    local = _fresh_local(dest, day)
    if local:
        log.info("osm_download_cached", source="local", path=str(local.path))
        return local
    if s3_client is not None:
        cached = _from_s3(s3_client, bucket, dest, lambda m: m.get("fetched_on") == day.isoformat())
        if cached:
            log.info("osm_download_cached", source="s3", path=str(cached.path))
            return cached

    expected_md5 = _fetch_md5(http, url, sleep)
    if s3_client is not None:
        cached = _from_s3(s3_client, bucket, dest, lambda m: m.get("md5") == expected_md5)
        if cached:
            log.info("osm_download_cached", source="s3", md5=expected_md5)
            return cached

    part = dest / "romania.osm.pbf.part"
    last_modified = _download_to(http, url, part, sleep)
    actual_md5 = file_md5(part)
    if actual_md5 != expected_md5:
        part.unlink(missing_ok=True)
        raise ChecksumMismatchError(f"MD5 {actual_md5} != {expected_md5}")

    modified = parsedate_to_datetime(last_modified) if last_modified else datetime.now(UTC)
    pbf = dest / f"romania-{modified.date().isoformat()}.osm.pbf"
    part.replace(pbf)
    meta = {
        "url": url,
        "md5": actual_md5,
        "last_modified": modified.isoformat(),
        "size_bytes": pbf.stat().st_size,
        "fetched_on": day.isoformat(),
    }
    meta_path = pbf.with_suffix("").with_suffix(".json")
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    if s3_client is not None:
        s3_store.upload_file(s3_client, bucket, f"{S3_PREFIX}{pbf.name}", pbf, {"md5": actual_md5})
        s3_store.upload_file(s3_client, bucket, f"{S3_PREFIX}{meta_path.name}", meta_path)
    log.info("osm_download_done", path=str(pbf), size_bytes=meta["size_bytes"], md5=actual_md5)
    return DownloadResult(pbf, meta_path, actual_md5, "geofabrik")
