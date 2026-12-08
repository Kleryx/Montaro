"""Step 55: `tags.mtb_scale_max` and `tags.mtb_scale_uphill_max` of MTB and cycling trails (#221)."""

from typing import TYPE_CHECKING

import montaro_api.core.models as m

from montaro_pipelines.osm.mtb import plan_mtb

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "mtb"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    ops, graded = plan_mtb(ctx.data["trails"], ctx.data["ways"])
    ctx.write(m.TRAILS, list(ops))
    ctx.stats["mtb_trails"] = len(ops)
    ctx.stats["mtb_trails_with_scale"] = graded
