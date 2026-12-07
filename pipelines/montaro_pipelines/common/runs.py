"""Documents in `import_runs` and `import_issues`."""

import uuid
from datetime import UTC, date, datetime
from typing import Any, Literal

from bson import ObjectId
from montaro_api.core import models as m
from pymongo.database import Database

RunKind = Literal["osm", "dem", "tiles", "transit", "routing"]
RunStatus = Literal["succeeded", "failed", "aborted"]
Severity = Literal["info", "warning", "error"]

Document = dict[str, Any]


def start_run(db: Database[Document], kind: RunKind, source_url: str | None = None) -> uuid.UUID:
    doc = m.new_document(m.IMPORT_RUNS, kind=kind, source_url=source_url)
    db[m.IMPORT_RUNS].insert_one(doc)
    run_id: uuid.UUID = doc["_id"]
    return run_id


def finish_run(
    db: Database[Document],
    run_id: uuid.UUID,
    status: RunStatus,
    *,
    stats: dict[str, Any] | None = None,
    error: str | None = None,
    source_date: date | None = None,
    source_checksum: str | None = None,
) -> None:
    changes: Document = {
        "status": status,
        "finished_at": m.now(),
        "stats": stats or {},
        "error": error,
    }
    if source_date is not None:
        changes["source_date"] = datetime(
            source_date.year, source_date.month, source_date.day, tzinfo=UTC
        )
    if source_checksum is not None:
        changes["source_checksum"] = source_checksum
    result = db[m.IMPORT_RUNS].update_one({"_id": run_id, "status": "running"}, {"$set": changes})
    if result.matched_count != 1:
        raise ValueError(f"import run {run_id} is not running")


def add_issue(
    db: Database[Document],
    run_id: uuid.UUID,
    severity: Severity,
    code: str,
    *,
    osm_type: str | None = None,
    osm_id: int | None = None,
    trail_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> ObjectId:
    doc = m.new_document(
        m.IMPORT_ISSUES,
        run_id=run_id,
        severity=severity,
        code=code,
        osm_type=osm_type,
        osm_id=osm_id,
        trail_id=trail_id,
        details=details,
    )
    inserted: ObjectId = db[m.IMPORT_ISSUES].insert_one(doc).inserted_id
    return inserted
