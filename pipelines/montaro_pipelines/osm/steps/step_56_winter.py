"""Step 56: `tags.winter`, `tags.piste:difficulty` and `tags.piste:grooming` of winter trails (#222)."""

from typing import TYPE_CHECKING

import montaro_api.core.models as m

from montaro_pipelines.osm.winter import plan_winter

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "winter"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    ops, tagged = plan_winter(ctx.data["trails"], ctx.data["ways"])
    ctx.write(m.TRAILS, list(ops))
    ctx.stats["winter_trails"] = len(ops)
    ctx.stats["winter_trails_with_piste_tags"] = tagged
