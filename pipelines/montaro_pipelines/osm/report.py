"""Quality report of one OSM import (issue #195, step 90 and `montaro-pipelines osm report`).

Statistics go into `import_runs.stats`; the Markdown report (in Romanian, for the team) is built
only from the run document, its `import_issues` and the trails it touched, so the same report can
be printed again later for any `run_id`. It is also stored in S3 under
`reports/import-<date>-<run_id>.md` in the data bucket.

The difference from the last `succeeded` run is stored as `stats["diff"]`: the new, retired,
reactivated and geometry-changed trails with id, OSM id and name (each list is capped at
`LIST_CAP`; the counts are exact).
"""

import uuid
from collections import Counter
from datetime import datetime
from typing import Any

import montaro_api.core.models as m
from pymongo.database import Database

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings

Document = dict[str, Any]

TOP_ISSUES = 50
LIST_CAP = 200
_SEVERITY_RANK = {"error": 0, "warning": 1, "info": 2}
_OSM_PATH = {"r": "relation", "w": "way", "n": "node"}
OSM_URL = "https://www.openstreetmap.org"

STAT_KEYS = (
    "relations_total", "trails_loaded", "trails_skipped", "trails_with_gaps", "gaps_total_m",
    "branches", "reversed_direction", "unknown_direction", "missing_name", "missing_marking",
    "unknown_marking", "pois_by_category", "retired", "reactivated", "geometry_changed",
    "new_trails", "dem_missing",
)  # fmt: skip


class RunNotFoundError(LookupError):
    """There is no import run with the given id."""


def _count(db: Database[Document], query: Document) -> int:
    return int(db[m.TRAILS].count_documents(query))


def collect_stats(db: Database[Document], run_id: uuid.UUID, stats: Document) -> Document:
    """The report statistics of the run, from the step statistics and the loaded documents."""
    mine: Document = {"last_import_run_id": run_id, "status": "active"}
    gaps = list(
        db[m.TRAILS].aggregate(
            [
                {"$match": {**mine, "gap_count": {"$gt": 0}}},
                {"$group": {"_id": None, "n": {"$sum": 1}, "len": {"$sum": "$gap_length_m"}}},
            ]
        )
    )
    categories = {
        doc["_id"]: doc["n"]
        for doc in db[m.POIS].aggregate(
            [
                {"$match": {"last_import_run_id": run_id, "status": "active"}},
                {"$group": {"_id": "$category", "n": {"$sum": 1}}},
            ]
        )
    }
    skipped: dict[str, int] = dict(stats.get("relations_skipped", {}))
    empty = int(stats.get("trails_skipped_empty_geometry", 0))
    if empty:
        skipped["empty_geometry"] = empty
    issues = stats.get("issues", {})
    has_tag = {"$or": [{"tags.osmc:symbol": {"$ne": None}}, {"tags.colour": {"$ne": None}}]}
    return {
        "relations_total": sum(stats.get("relations_by_route", {}).values()),
        "trails_loaded": int(stats.get("trails_inserted", 0)) + int(stats.get("trails_updated", 0)),
        "trails_skipped": skipped,
        "trails_with_gaps": gaps[0]["n"] if gaps else 0,
        "gaps_total_m": round(gaps[0]["len"]) if gaps else 0,
        "branches": int(issues.get("branch", 0)),
        "reversed_direction": _count(db, {**mine, "osm_direction_reversed": True}),
        "unknown_direction": _count(db, {**mine, "direction_confidence": "unknown"}),
        "missing_name": _count(db, {**mine, "$or": [{"name": None}, {"name": ""}]}),
        "missing_marking": _count(
            db, {**mine, "marking": None, "tags.osmc:symbol": None, "tags.colour": None}
        ),
        "unknown_marking": _count(db, {**mine, "marking": None, **has_tag}),
        "pois_by_category": dict(sorted(categories.items())),
        "retired": int(stats.get("retired", 0)),
        "reactivated": int(stats.get("reactivated", 0)),
        "geometry_changed": max(
            0, int(stats.get("trails_changed_geometry", 0)) - int(stats.get("trails_inserted", 0))
        ),
        "new_trails": int(stats.get("trails_inserted", 0)),
        "dem_missing": int(issues.get("dem_missing", 0)),
    }


def _entry(doc: Document) -> Document:
    return {"id": str(doc["_id"]), "osm_id": doc.get("osm_id"), "name": doc.get("name")}


def _entries(db: Database[Document], query: Document) -> list[Document]:
    docs = db[m.TRAILS].find(query, {"name": 1, "osm_id": 1}).sort("osm_id", 1).limit(LIST_CAP)
    return [_entry(doc) for doc in docs]


def collect_diff(
    db: Database[Document],
    run_id: uuid.UUID,
    started_at: datetime,
    changed_trail_ids: list[uuid.UUID],
) -> Document:
    """The trails that differ from the previous `succeeded` run."""
    previous = db[m.IMPORT_RUNS].find_one(
        {"kind": "osm", "status": "succeeded", "_id": {"$ne": run_id}},
        {"_id": 1, "started_at": 1},
        sort=[("started_at", -1)],
    )
    new_query: Document = {"last_import_run_id": run_id, "created_at": {"$gte": started_at}}
    new_ids = {d["_id"] for d in db[m.TRAILS].find(new_query, {"_id": 1})}
    reactivated_ids = [
        d["trail_id"]
        for d in db[m.IMPORT_ISSUES].find(
            {"run_id": run_id, "code": "reactivated", "trail_id": {"$ne": None}}, {"trail_id": 1}
        )
    ]
    return {
        "previous_run_id": str(previous["_id"]) if previous else None,
        "new": _entries(db, new_query),
        "retired": _entries(db, {"status": "retired", "retired_at": {"$gte": started_at}}),
        "reactivated": _entries(db, {"_id": {"$in": reactivated_ids}}),
        "geometry_changed": _entries(
            db, {"_id": {"$in": [i for i in changed_trail_ids if i not in new_ids]}}
        ),
    }


def osm_link(osm_type: str | None, osm_id: int | None) -> str:
    if osm_id is None or osm_type not in _OSM_PATH:
        return ""
    return f"{OSM_URL}/{_OSM_PATH[osm_type]}/{osm_id}"


def _cell(value: Any) -> str:
    text = "" if value is None else str(value)
    return text.replace("|", "\\|").replace("\n", " ")


def _table(headers: list[str], rows: list[list[Any]]) -> list[str]:
    lines = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    lines += ["| " + " | ".join(_cell(c) for c in row) + " |" for row in rows]
    return lines


def top_issues(issues: list[Document], limit: int = TOP_ISSUES) -> list[Document]:
    """The most serious issues first; ties by code and OSM id so the report is stable."""
    ordered = sorted(
        issues,
        key=lambda i: (_SEVERITY_RANK.get(i["severity"], 9), i["code"], i.get("osm_id") or 0),
    )
    return ordered[:limit]


def render_markdown(run: Document, issues: list[Document]) -> str:
    """The Markdown report of a run (its `stats` must already hold the report statistics)."""
    stats: Document = run.get("stats", {})
    diff: Document = stats.get("diff", {})
    started = run.get("started_at")
    day = started.date().isoformat() if started else "necunoscută"
    out = [f"# Raport de import OSM – {day}", ""]
    out += ["## Rezumat", ""]
    out += [
        f"- Rulare: `{run['_id']}` ({run.get('status', 'necunoscut')})",
        f"- Relații găsite: {stats.get('relations_total', 'necunoscut')}",
        f"- Trasee încărcate: {stats.get('trails_loaded', 'necunoscut')}"
        f" (noi: {stats.get('new_trails', 'necunoscut')})",
        f"- Trasee cu goluri: {stats.get('trails_with_gaps', 'necunoscut')}"
        f" ({stats.get('gaps_total_m', 'necunoscut')} m în total)",
        f"- Retrase: {stats.get('retired', 'necunoscut')}, "
        f"reactivate: {stats.get('reactivated', 'necunoscut')}, "
        f"cu geometrie schimbată: {stats.get('geometry_changed', 'necunoscut')}",
        "",
    ]
    out += ["## Statistici", ""]
    scalar = [
        ("Ramificații", "branches"), ("Direcție inversată față de OSM", "reversed_direction"),
        ("Direcție necunoscută", "unknown_direction"), ("Fără nume", "missing_name"),
        ("Fără marcaj", "missing_marking"), ("Marcaj necunoscut", "unknown_marking"),
        ("Fără relief (DEM)", "dem_missing"),
    ]  # fmt: skip
    out += _table(["Indicator", "Valoare"], [[label, stats.get(k, "")] for label, k in scalar])
    out += ["", "### Trasee sărite, pe motive", ""]
    skipped = stats.get("trails_skipped", {})
    out += (
        _table(["Motiv", "Număr"], [[k, v] for k, v in sorted(skipped.items())])
        if skipped
        else ["Niciunul."]
    )
    out += ["", "### Puncte de interes pe categorii", ""]
    pois = stats.get("pois_by_category", {})
    out += _table(["Categorie", "Număr"], [[k, v] for k, v in pois.items()]) if pois else ["Niciunul."]

    previous = diff.get("previous_run_id")
    out += ["", "## Diferența față de ultima rulare reușită", ""]
    out += [f"Rularea anterioară: `{previous}`." if previous else "Nu există o rulare anterioară."]
    for key, title in (
        ("new", "Trasee noi"), ("retired", "Trasee retrase"),
        ("reactivated", "Trasee reactivate"), ("geometry_changed", "Trasee cu geometrie schimbată"),
    ):  # fmt: skip
        entries = diff.get(key, [])
        out += ["", f"### {title} ({len(entries)})", ""]
        if entries:
            out += _table(
                ["ID", "Relație OSM", "Nume"],
                [[e["id"], f"[{e['osm_id']}]({osm_link('r', e['osm_id'])})", e["name"]]
                 for e in entries],
            )  # fmt: skip
        else:
            out += ["Niciunul."]

    out += ["", f"## Primele {TOP_ISSUES} probleme, după gravitate", ""]
    chosen = top_issues(issues)
    if not chosen:
        out += ["Nicio problemă."]
    else:
        rows = []
        for issue in chosen:
            link = osm_link(issue.get("osm_type"), issue.get("osm_id"))
            ref = f"[{issue['osm_type']}{issue['osm_id']}]({link})" if link else ""
            rows.append([issue["severity"], issue["code"], ref])
        out += _table(["Gravitate", "Cod", "Obiect OSM"], rows)
        total = sum(Counter(i["code"] for i in issues).values())
        out += ["", f"Probleme în total: {total}."]
    out += ["", "Date © OpenStreetMap contributors (ODbL).", ""]
    return "\n".join(out)


def report_key(run: Document) -> str:
    started: datetime = run["started_at"]
    return f"reports/import-{started.date().isoformat()}-{run['_id']}.md"


def upload_report(run: Document, markdown: str) -> str:
    """Stores the report in the data bucket and returns its key."""
    key = report_key(run)
    client = s3_store.make_client()
    client.put_object(
        Bucket=get_settings().s3_bucket_data,
        Key=key,
        Body=markdown.encode("utf-8"),
        ContentType="text/markdown; charset=utf-8",
    )
    return key


def build_report(db: Database[Document], run_id: uuid.UUID) -> str:
    """The Markdown report of a stored run; `RunNotFoundError` when there is none."""
    run = db[m.IMPORT_RUNS].find_one({"_id": run_id, "kind": "osm"})
    if run is None:
        raise RunNotFoundError(str(run_id))
    issues = list(db[m.IMPORT_ISSUES].find({"run_id": run_id}))
    return render_markdown(run, issues)
