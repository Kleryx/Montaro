"""Step 10: route relations, their ways (#69) and the POIs (#102) from the PBF."""

from typing import TYPE_CHECKING

from montaro_pipelines.osm.extract import extract
from montaro_pipelines.osm.pois import extract_pois

if TYPE_CHECKING:
    from montaro_pipelines.osm.cmd_import import ImportContext

NAME = "extract"
POST_COMMIT = False


def run(ctx: "ImportContext") -> None:
    result = extract(ctx.pbf_path)
    pois = extract_pois(ctx.pbf_path)
    ctx.data["relations"] = result.relations
    ctx.data["ways"] = result.ways
    ctx.data["pois"] = pois
    ctx.stats["relations_by_route"] = dict(result.stats.relations_by_route)
    ctx.stats["ways"] = result.stats.ways
    ctx.stats["missing_ways"] = result.stats.missing_ways
    ctx.stats["pois"] = len(pois)
