"""Step 90: statistics, difference from the last run and the Markdown quality report (#195).

Logic in `osm/report.py`. Runs after the data was written (`POST_COMMIT = True`). A storage that is
not configured does not fail the import: the report is just not stored, and the run says so with
the `report_not_stored` issue.
"""

from typing import TYPE_CHECKING

import montaro_api.core.models as m

from montaro_pipelines.common.s3 import StorageNotConfiguredError
from montaro_pipelines.osm.report import (
    collect_diff,
    collect_stats,
    render_markdown,
    upload_report,
)

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "report"
POST_COMMIT = True


def run(ctx: "ImportContext") -> None:
    run_doc = ctx.db[m.IMPORT_RUNS].find_one({"_id": ctx.run_id})
    if run_doc is None:  # a dry run creates no run document, so there is nothing to report on
        ctx.stats["report_skipped"] = "dry_run"
        return
    ctx.stats.update(collect_stats(ctx.db, ctx.run_id, ctx.stats))
    ctx.stats["diff"] = collect_diff(
        ctx.db, ctx.run_id, run_doc["started_at"], list(ctx.data.get("changed_trail_ids", []))
    )
    issues = list(ctx.db[m.IMPORT_ISSUES].find({"run_id": ctx.run_id}))
    markdown = render_markdown({**run_doc, "stats": ctx.stats}, issues)
    try:
        ctx.stats["report_key"] = upload_report(run_doc, markdown)
    except StorageNotConfiguredError:
        ctx.stats["report_key"] = None
        ctx.issue("warning", "report_not_stored", details={"reason": "s3_not_configured"})
