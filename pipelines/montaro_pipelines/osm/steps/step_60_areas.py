"""Step 60: județele și ariile protejate din OSM și legătura lor cu traseele (issue #192).

Logica e în `osm/areas.py`. Traseele active sunt cele din extras (geometria nouă) plus cele
din baza de date care nu apar în extras (geometria stocată).
"""

import uuid
from typing import TYPE_CHECKING, Any

import montaro_api.core.models as m
from pymongo import DeleteMany, InsertOne

from montaro_pipelines.osm.areas import extract_areas, link_trails, plan_areas
from montaro_pipelines.osm.load import _existing, clean_parts

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "areas"
POST_COMMIT = False

_BATCH = 500


def _inserted_trail_ids(ctx: "ImportContext") -> dict[int, uuid.UUID]:
    """`osm_id` -> `_id` pentru traseele noi puse în coada de scrieri de pasul 30."""
    ids: dict[int, uuid.UUID] = {}
    for collection, ops in ctx.writes:
        if collection != m.TRAILS:
            continue
        for op in ops:
            if isinstance(op, InsertOne):
                doc: dict[str, Any] = op._doc  # noqa: SLF001 - nu există alt acces la documentul din coadă
                ids[doc["osm_id"]] = doc["_id"]
    return ids


def _trail_geometries(ctx: "ImportContext") -> list[tuple[uuid.UUID, list[list[list[float]]]]]:
    prepared = ctx.data.get("trails", [])
    keys = [("r", p.relation.id) for p in prepared]
    stored = _existing(ctx.db, m.TRAILS, keys, {"_id": 1})
    new_ids = _inserted_trail_ids(ctx)
    trails: list[tuple[uuid.UUID, list[list[list[float]]]]] = []
    seen_ids: set[uuid.UUID] = set()
    for item in prepared:
        old = stored.get(("r", item.relation.id))
        trail_id = old["_id"] if old is not None else new_ids.get(item.relation.id)
        parts = clean_parts(item.route.parts)
        if trail_id is None or not parts:
            continue
        seen_ids.add(trail_id)
        trails.append((trail_id, parts))
    for doc in ctx.db[m.TRAILS].find({"status": "active"}, {"_id": 1, "geom": 1}):
        if doc["_id"] not in seen_ids and doc.get("geom"):
            trails.append((doc["_id"], doc["geom"]["coordinates"]))
    return trails


def run(ctx: "ImportContext") -> None:
    areas = extract_areas(ctx.pbf_path)
    plan = plan_areas(ctx.db, areas)
    for collection, ops in plan.writes:
        ctx.write(collection, ops)
    ctx.stats.update(plan.stats)

    trails = _trail_geometries(ctx)
    links = link_trails(trails, plan.active)
    trail_ids = [trail_id for trail_id, _ in trails]
    for start in range(0, len(trail_ids), _BATCH):
        ctx.write(m.TRAIL_AREAS, [DeleteMany({"trail_id": {"$in": trail_ids[start : start + _BATCH]}})])
    for start in range(0, len(links), _BATCH):
        ctx.write(m.TRAIL_AREAS, [InsertOne(link) for link in links[start : start + _BATCH]])
    ctx.stats["trail_areas"] = len(links)
