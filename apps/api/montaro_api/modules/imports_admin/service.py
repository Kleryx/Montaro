"""Read-only views of `import_runs`, their `import_issues` and the Markdown report in S3."""

import uuid
from datetime import datetime
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.core.storage import storage
from montaro_api.modules.imports_admin.schemas import (
    IssueCounts,
    IssueOut,
    IssuePage,
    ReportOut,
    RunDetail,
    RunOut,
    RunPage,
    TrailRef,
)

# Headline numbers of an OSM run (`osm/report.py`, issue #195), in display order.
MAIN_STATS = (
    "relations_total",
    "trails_loaded",
    "new_trails",
    "retired",
    "reactivated",
    "geometry_changed",
    "trails_with_gaps",
)
# Runs of other kinds record their own keys; show a few of their plain numbers.
FALLBACK_STATS = 4

# Report written by the import (issue #195): `reports/import-<date>-<run_id>.md`, data bucket.
REPORT_KEY = "reports/import-{date}-{run_id}.md"


def _invalid_cursor() -> AppError:
    return AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )  # fmt: skip


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def main_stats(stats: dict[str, Any]) -> dict[str, Any]:
    chosen = {k: stats[k] for k in MAIN_STATS if _is_number(stats.get(k))}
    if chosen:
        return chosen
    numbers = sorted(k for k, v in stats.items() if _is_number(v))
    return {k: stats[k] for k in numbers[:FALLBACK_STATS]}


async def issue_counts(db: Database, run_ids: list[uuid.UUID]) -> dict[uuid.UUID, IssueCounts]:
    counts = {run_id: IssueCounts() for run_id in run_ids}
    pipeline: list[Document] = [
        {"$match": {"run_id": {"$in": run_ids}}},
        {"$group": {"_id": {"run": "$run_id", "severity": "$severity"}, "n": {"$sum": 1}}},
    ]
    async for row in await db[m.IMPORT_ISSUES].aggregate(pipeline):
        setattr(counts[row["_id"]["run"]], row["_id"]["severity"], row["n"])
    return counts


def _run_fields(doc: Document, counts: IssueCounts) -> dict[str, Any]:
    stats = doc.get("stats") or {}
    return {
        "id": doc["_id"],
        "kind": doc["kind"],
        "status": doc["status"],
        "started_at": doc["started_at"],
        "finished_at": doc.get("finished_at"),
        "source_date": doc.get("source_date"),
        "error": doc.get("error"),
        "main_stats": main_stats(stats),
        "issue_counts": counts,
    }


def _runs_after(cursor_k: Any, cursor_id: str) -> dict[str, Any]:
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise _invalid_cursor() from exc
    return {"$or": [{"started_at": {"$lt": when}}, {"started_at": when, "_id": {"$lt": last}}]}


async def list_runs(db: Database, kind: str | None, page: PageParams) -> RunPage:
    """Runs, newest first, optionally of one kind."""
    query: dict[str, Any] = {"kind": kind} if kind else {}
    if page.cursor is not None:
        query = {"$and": [query, _runs_after(page.cursor.k, page.cursor.id)]}
    docs = [
        d
        async for d in db[m.IMPORT_RUNS]
        .find(query)
        .sort([("started_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    counts = await issue_counts(db, [d["_id"] for d in docs])
    next_cursor = (
        encode_cursor(int(docs[-1]["started_at"].timestamp() * 1000), docs[-1]["_id"])
        if more
        else None
    )
    items = [RunOut(**_run_fields(d, counts[d["_id"]])) for d in docs]
    return RunPage(items=items, next_cursor=next_cursor)


async def _run(db: Database, run_id: uuid.UUID) -> Document:
    doc = await db[m.IMPORT_RUNS].find_one({"_id": run_id})
    if doc is None:
        raise AppError("not_found", 404, "Import run not found.")
    return doc


async def get_run(db: Database, run_id: uuid.UUID) -> RunDetail:
    doc = await _run(db, run_id)
    counts = await issue_counts(db, [run_id])
    codes = sorted(await db[m.IMPORT_ISSUES].distinct("code", {"run_id": run_id}))
    return RunDetail(
        **_run_fields(doc, counts[run_id]),
        source_url=doc.get("source_url"),
        source_checksum=doc.get("source_checksum"),
        stats=doc.get("stats") or {},
        issue_codes=codes,
    )


async def list_issues(
    db: Database,
    run_id: uuid.UUID,
    severity: str | None,
    code: str | None,
    page: PageParams,
) -> IssuePage:
    """Issues of a run in the order the import recorded them."""
    await _run(db, run_id)
    query: dict[str, Any] = {"run_id": run_id}
    if severity:
        query["severity"] = severity
    if code:
        query["code"] = code
    if page.cursor is not None:
        try:
            query["_id"] = {"$gt": ObjectId(page.cursor.id)}
        except InvalidId as exc:
            raise _invalid_cursor() from exc
    docs = [d async for d in db[m.IMPORT_ISSUES].find(query).sort("_id", 1).limit(page.limit + 1)]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    trail_ids = list({d["trail_id"] for d in docs if d.get("trail_id") is not None})
    trails = {
        t["_id"]: TrailRef(id=t["_id"], slug=t["slug"], name=t.get("name"))
        async for t in db[m.TRAILS].find({"_id": {"$in": trail_ids}}, {"slug": 1, "name": 1})
    }
    items = [
        IssueOut(
            id=str(d["_id"]),
            severity=d["severity"],
            code=d["code"],
            osm_type=d.get("osm_type"),
            osm_id=d.get("osm_id"),
            trail_id=d.get("trail_id"),
            trail=trails.get(d.get("trail_id")) if d.get("trail_id") else None,
            details=d.get("details"),
            created_at=d["created_at"],
        )
        for d in docs
    ]
    next_cursor = encode_cursor(0, docs[-1]["_id"]) if more else None
    return IssuePage(items=items, next_cursor=next_cursor)


def report_keys(doc: Document) -> list[str]:
    """Possible report keys: a run is dated by its start or, past midnight, by its end."""
    keys: list[str] = []
    for when in (doc.get("started_at"), doc.get("finished_at")):
        if isinstance(when, datetime):
            key = REPORT_KEY.format(date=when.date().isoformat(), run_id=doc["_id"])
            if key not in keys:
                keys.append(key)
    return keys


async def get_report(db: Database, run_id: uuid.UUID) -> ReportOut:
    doc = await _run(db, run_id)
    data = storage("data")
    for key in report_keys(doc):
        try:
            body = await data.get(key)
        except AppError as exc:
            if exc.code == "not_found":
                continue
            raise
        return ReportOut(run_id=run_id, markdown=body.decode("utf-8", errors="replace"))
    raise AppError("report_not_found", 404, "The report of this import run was not found.")
