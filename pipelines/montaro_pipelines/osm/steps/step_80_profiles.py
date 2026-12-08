"""Step 80: profilele de altitudine și statisticile traseelor din Copernicus DEM (issue #194).

Logica e în `dem/profiles.py`. Rulează după scrierea traseelor (`POST_COMMIT = True`) și
procesează traseele noi, cele cu geometria schimbată (inclusiv prin schimbarea direcției, care
inversează geometria) și, cu `--opt recompute_profiles=true`, toate traseele active.
Lipsa rasterului DEM nu se maschează: pasul e sărit cu problema `dem_not_configured`.
"""

from typing import TYPE_CHECKING

import montaro_api.core.models as m
from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]

from montaro_pipelines.dem.profiles import BATCH_SIZE, dem_path, plan_batch

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "profiles"
POST_COMMIT = True


def _trail_ids(ctx: "ImportContext") -> list:
    if ctx.options.get("recompute_profiles", "").lower() in ("1", "true", "yes"):
        return [d["_id"] for d in ctx.db[m.TRAILS].find({"status": "active"}, {"_id": 1})]
    return list(ctx.data.get("changed_trail_ids", []))


def run(ctx: "ImportContext") -> None:
    trail_ids = _trail_ids(ctx)
    ctx.stats["profiles_requested"] = len(trail_ids)
    if not trail_ids:
        return
    path = dem_path(ctx.options)
    if not path.exists():
        ctx.issue("warning", "dem_not_configured", details={"path": str(path)})
        ctx.stats["profiles_computed"] = 0
        return
    computed = 0
    with DemSampler(path) as dem:

        def sample(points):  # type: ignore[no-untyped-def]
            return [None if v != v else float(v) for v in dem.sample_many(points)]

        for start in range(0, len(trail_ids), BATCH_SIZE):
            batch = plan_batch(ctx.db, trail_ids[start : start + BATCH_SIZE], sample)
            ctx.write(m.TRAIL_PROFILES, batch.profile_ops)
            ctx.write(m.TRAILS, batch.trail_ops)
            for trail_id, osm_id, ratio in batch.missing:
                ctx.issue(
                    "warning",
                    "dem_missing",
                    osm_type="r",
                    osm_id=osm_id,
                    trail_id=trail_id,
                    details={"missing_ratio": round(ratio, 3)},
                )
            computed += batch.computed
    ctx.stats["profiles_computed"] = computed

