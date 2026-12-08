"""Step 50: stages of very long trails (#191): super-route children and generated stages."""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.stages import plan_stages

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "stages"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    plan = plan_stages(
        ctx.db,
        ctx.data["relations"],
        ctx.data["trails"],
        ctx.data["pois"],
        ctx.writes,
        ctx.run_id,
    )
    ctx.write("trails", plan.ops)
    for severity, code, osm_id, details in plan.issues:
        ctx.issue(severity, code, osm_type="r", osm_id=osm_id, details=details or None)  # type: ignore[arg-type]
    ctx.stats["stages"] = plan.stats
