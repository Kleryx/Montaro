"""Step 40: retires the trails and POIs missing from the extract, reactivates the returning ones."""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.retire import RetirementThresholdExceeded, plan_retirement

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "retire"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    allow = ctx.options.get("allow_mass_retire", "").lower() in ("1", "true", "yes")
    try:
        plan = plan_retirement(
            ctx.db,
            ctx.data["seen_trails"],
            ctx.data["seen_pois"],
            allow_mass_retire=allow,
        )
    except RetirementThresholdExceeded as exc:
        # The runner discards the queue, so the database stays unchanged.
        ctx.stats["retirement_aborted"] = {
            "code": exc.code,
            "to_retire": exc.to_retire,
            "active": exc.active,
        }
        raise
    for collection, ops in plan.writes:
        ctx.write(collection, list(ops))
    for trail_id, osm_id in plan.reactivated_trails:
        ctx.issue("info", "reactivated", osm_type="r", osm_id=osm_id, trail_id=trail_id)
    for osm_type, osm_id in plan.reactivated_pois:
        ctx.issue("info", "reactivated", osm_type=osm_type, osm_id=osm_id)
    ctx.stats.update(plan.stats)
