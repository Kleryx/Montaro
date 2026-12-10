"""Daily cleanup of the media bucket (#752): the files of deleted and rejected photos, orphans,
and the storage report the admin page shows.

Deleting a photo already removes its three variants right away (`service.delete_photo`). This job
is the safety net: it removes what a failed delete, a crash or a rejection left behind, and counts
what the bucket really holds, so the admin figures are the bucket's, not an estimate.
"""

import asyncio
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.storage import Storage
from montaro_api.modules.photos import service
from montaro_api.modules.photos.schema import PHOTO_STORAGE_REPORTS, PHOTO_UPLOADS, PHOTOS

PHOTO_PREFIX = "photos/"
UPLOAD_PREFIX = "uploads/"
_PHOTO_KEY = re.compile(r"^photos/([0-9a-f-]{36})/[^/]+$")
_UPLOAD_KEY = re.compile(r"^uploads/([0-9a-f-]{36})$")
# Originals live for the upload window only; after this they are leftovers of a lost upload.
UPLOAD_LEFTOVER_AFTER = service.UPLOAD_TTL + timedelta(hours=1)


@dataclass
class BucketObject:
    key: str
    size: int
    modified: datetime


@dataclass
class CleanupReport:
    run_at: datetime
    objects: int = 0
    bytes: int = 0
    rejected_deleted: int = 0
    orphan_photos_deleted: int = 0
    orphan_uploads_deleted: int = 0
    failed: int = 0
    errors: list[str] = field(default_factory=list)


async def list_objects(store: Storage, prefix: str) -> list[BucketObject]:
    """Every object under `prefix`, following the pagination of the bucket."""

    def run() -> list[BucketObject]:
        found: list[BucketObject] = []
        paginator = store.client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=store.bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                found.append(BucketObject(item["Key"], int(item["Size"]), item["LastModified"]))
        return found

    return await asyncio.to_thread(run)


async def _delete_keys(store: Storage, keys: list[str], report: CleanupReport) -> bool:
    """Deletes the keys; a storage error is counted and reported, never hidden."""
    try:
        for key in keys:
            await store.delete(key)
    except Exception as exc:  # AppError, or a storage client error: the next run retries
        report.failed += 1
        report.errors.append(f"{type(exc).__name__}: {exc}"[:200])
        return False
    return True


async def delete_rejected_files(
    db: Database, store: Storage, report: CleanupReport, now: datetime
) -> None:
    """The files of rejected photos, once the moderators' grace period is over."""
    grace = now - timedelta(days=service.get_photo_settings().rejected_grace_days)
    query: dict[str, Any] = {
        "status": "rejected",
        "files_deleted_at": None,
        "updated_at": {"$lt": grace},
    }
    async for photo in db[PHOTOS].find(query):
        if await _delete_keys(store, service.photo_keys(photo["_id"]), report):
            await db[PHOTOS].update_one(
                {"_id": photo["_id"]}, {"$set": {"files_deleted_at": now}}
            )
            report.rejected_deleted += 1


async def delete_orphans(
    db: Database, store: Storage, report: CleanupReport, now: datetime
) -> None:
    """Objects no photo or pending upload points to, and so old that no job can still need them.
    Counts what the bucket holds (after the deletions of this run) into the report."""
    min_age = timedelta(hours=service.get_photo_settings().orphan_min_age_hours)
    live_photos = {
        d["_id"] async for d in db[PHOTOS].find({"files_deleted_at": None}, {"_id": 1})
    }
    pending_uploads = {
        d["_id"] async for d in db[PHOTO_UPLOADS].find({"status": "pending"}, {"_id": 1})
    }
    processing_uploads = {
        d["upload_id"] async for d in db[PHOTOS].find({"status": "processing"}, {"upload_id": 1})
    }

    for obj in await list_objects(store, PHOTO_PREFIX):
        match = _PHOTO_KEY.match(obj.key)
        photo_id = _uuid(match.group(1)) if match else None
        # No such photo (deleted, or never saved), or its files were already declared deleted.
        orphan = photo_id is None or photo_id not in live_photos
        if orphan and now - obj.modified > min_age:
            if await _delete_keys(store, [obj.key], report):
                report.orphan_photos_deleted += 1
                continue
        report.objects += 1
        report.bytes += obj.size

    for obj in await list_objects(store, UPLOAD_PREFIX):
        match = _UPLOAD_KEY.match(obj.key)
        upload_id = _uuid(match.group(1)) if match else None
        wanted = upload_id in pending_uploads or upload_id in processing_uploads
        if not wanted and now - obj.modified > UPLOAD_LEFTOVER_AFTER:
            if await _delete_keys(store, [obj.key], report):
                report.orphan_uploads_deleted += 1
                continue
        report.objects += 1
        report.bytes += obj.size


def _uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


async def run_cleanup(db: Database, store: Storage | None = None) -> CleanupReport:
    """One full pass. Storage failures are kept in the report and raised at the end, so the job
    shows as failed (and nobody reads a clean report that hides an error)."""
    store = store or service.media()
    now = m.now()
    report = CleanupReport(run_at=now)
    await delete_rejected_files(db, store, report, now)
    await delete_orphans(db, store, report, now)
    await db[PHOTO_STORAGE_REPORTS].replace_one(
        {"_id": "latest"},
        {
            "_id": "latest",
            "run_at": now,
            "objects": report.objects,
            "bytes": report.bytes,
            "rejected_deleted": report.rejected_deleted,
            "orphan_photos_deleted": report.orphan_photos_deleted,
            "orphan_uploads_deleted": report.orphan_uploads_deleted,
            "failed": report.failed,
        },
        upsert=True,
    )
    if report.failed:
        raise RuntimeError(f"Photo cleanup: {report.failed} deletions failed: {report.errors[:3]}")
    return report
