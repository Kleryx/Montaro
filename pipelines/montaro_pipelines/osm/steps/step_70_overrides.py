"""Step 70: corecturile locale ale traseelor (#193); logica e în `osm/overrides.py`.

Rulează după încărcare, retragere, etape și arii, ca să se aplice peste starea finală.
"""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.overrides import plan_overrides

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "overrides"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    plan = plan_overrides(ctx.db, ctx.writes)
    for collection, ops in plan.writes:
        ctx.write(collection, list(ops))
    osm_ids = dict(plan.needs_review)
    for trail_id, osm_id in plan.needs_review:
        ctx.issue("warning", "override_needs_review", osm_type="r", osm_id=osm_id, trail_id=trail_id)
    for trail_id, name, reason in plan.invalid:
        ctx.issue(
            "warning",
            "override_invalid_value",
            trail_id=trail_id,
            details={"field": name, "reason": reason, "osm_id": osm_ids.get(trail_id)},
        )
    # Traseele cu direcția schimbată trebuie să-și recalculeze profilul (#194).
    changed: list = ctx.data.setdefault("changed_trail_ids", [])
    for trail_id in plan.direction_changed:
        if trail_id not in changed:
            changed.append(trail_id)
    ctx.stats.update(plan.stats)
