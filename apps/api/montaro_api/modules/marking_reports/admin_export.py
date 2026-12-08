"""The editors' export of marking reports, as GeoJSON or CSV, for the people who mark trails.

Neither format has the author. Text cells that a spreadsheet could read as a formula are
prefixed with an apostrophe.
"""

import csv
import io
import json
from typing import Any

from montaro_api.modules.marking_reports.schemas import AdminMarkingReport

COLUMNS = (
    "id", "kind", "status", "observed_on", "lon", "lat", "trail_id", "trail_name", "text",
    "note", "photos_count", "created_at",
)  # fmt: skip
_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def _cell(value: Any) -> Any:
    if isinstance(value, str) and value.startswith(_FORMULA_START):
        return "'" + value
    return "" if value is None else value


def _properties(report: AdminMarkingReport) -> dict[str, Any]:
    return {
        "id": str(report.id),
        "kind": report.kind,
        "status": report.status,
        "observed_on": report.observed_on.isoformat(),
        "trail_id": str(report.trail_id) if report.trail_id else None,
        "trail_name": report.trail_name,
        "text": report.text,
        "note": report.note,
        "photos_count": report.photos_count,
        "created_at": report.created_at.isoformat().replace("+00:00", "Z"),
    }


def to_geojson(reports: list[AdminMarkingReport]) -> str:
    features = [
        {"type": "Feature", "id": str(r.id), "geometry": r.geometry, "properties": _properties(r)}
        for r in reports
    ]
    return json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False)


def to_csv(reports: list[AdminMarkingReport]) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(COLUMNS)
    for r in reports:
        props = _properties(r)
        lon, lat = r.geometry["coordinates"][:2]
        row = {**props, "lon": lon, "lat": lat}
        writer.writerow([_cell(row[c]) for c in COLUMNS])
    return out.getvalue()
