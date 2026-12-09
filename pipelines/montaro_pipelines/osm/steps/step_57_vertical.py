"""Step 57: via ferrata din OSM, ca trasee cu `activity = "via_ferrata"` (issue #223)."""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.vertical import extract_via_ferrata, group_ways, plan_vertical

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "vertical"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    groups = group_ways(extract_via_ferrata(ctx.pbf_path))
    plan = plan_vertical(ctx.db, groups, ctx.run_id)
    for collection, ops in plan.writes:
        ctx.write(collection, ops)
    for severity, code, osm_id, details in plan.issues:
        ctx.issue(severity, code, osm_type="w", osm_id=osm_id, details=details)  # type: ignore[arg-type]
    ctx.stats["vertical"] = plan.stats
