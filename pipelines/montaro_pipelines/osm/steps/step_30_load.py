"""Step 30: upserts of trails, ways, members, POIs and trail–POI links (see `osm/load.py`)."""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.load import plan_load

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "load"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    plan = plan_load(ctx.db, ctx.data["trails"], ctx.data["ways"], ctx.data["pois"], ctx.run_id)
    for collection, ops in plan.writes:
        ctx.write(collection, ops)
    ctx.data["seen_trails"] = plan.seen_trails
    ctx.data["seen_pois"] = plan.seen_pois
    ctx.data["changed_trail_ids"] = plan.changed_trail_ids
    ctx.stats.update(plan.stats)
