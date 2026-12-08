"""CSV of the park statistics. Text cells a spreadsheet could read as a formula get an apostrophe."""

import csv
import io
from typing import Any

from montaro_api.modules.park_insights.schemas import InsightRow

COLUMNS = ("week_start", "area_id", "area_name", "trail_id", "trail_name", "visits", "users")
_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def _cell(value: Any) -> Any:
    if isinstance(value, str) and value.startswith(_FORMULA_START):
        return "'" + value
    return "" if value is None else value


def to_csv(rows: list[InsightRow]) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(COLUMNS)
    for r in rows:
        values = {
            "week_start": r.week_start.isoformat(),
            "area_id": str(r.area_id),
            "area_name": r.area_name,
            "trail_id": str(r.trail_id),
            "trail_name": r.trail_name,
            "visits": r.visits,
            "users": r.users,
        }
        writer.writerow([_cell(values[c]) for c in COLUMNS])
    return out.getvalue()
