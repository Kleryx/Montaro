"""Index of the named peaks (`category: peak`), paginated, with filters and sorting.

The SQL `ORDER BY ... LIMIT/OFFSET` and `ST_Distance` become a `find`/`aggregate` on `pois`:
the distance comes from `$geoNear` (2dsphere index of `geom`), the massif of a peak from
`$geoIntersects` on the massif outlines and the massif filter from `$geoWithin` on the outline.
"""

import asyncio
import re
import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.pois.schemas import PeakListItem, PeakListPage
from montaro_api.modules.pois.service import _rounded
from montaro_api.modules.trails.service import OSM_ATTRIBUTION

SORTS = ("ele", "name", "distance")
MAX_LIMIT = 100


def _invalid(field: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": "invalid"}]},
    )


async def _massif_of(db: Database, poi: Document) -> str | None:
    area = await db[m.AREAS].find_one(
        {
            "kind": "massif",
            "status": "active",
            "geom": {"$geoIntersects": {"$geometry": poi["geom"]}},
        },
        {"name": 1},
        sort=[("name_normalized", 1)],
    )
    return area.get("name") if area else None


async def list_peaks(
    db: Database,
    *,
    q: str | None,
    massif_id: str | None,
    min_ele_m: int | None,
    sort: str,
    lon: float | None,
    lat: float | None,
    offset: int,
    limit: int,
) -> PeakListPage:
    if sort not in SORTS:
        raise _invalid("sort")
    if (lon is None) != (lat is None):
        raise _invalid("lon")
    if sort == "distance" and lon is None:
        raise _invalid("lon")

    query: Document = {
        "status": "active",
        "category": "peak",
        "name": {"$type": "string", "$ne": ""},
    }
    if min_ele_m is not None:
        query["ele_m"] = {"$gte": min_ele_m}  # peaks without altitude do not match
    needle = normalize(q) if q else None
    if needle:
        query["name_normalized"] = {"$regex": re.escape(needle)}
    if massif_id:
        try:
            area_id = uuid.UUID(massif_id)
        except ValueError as exc:
            raise _invalid("massif_id") from exc
        area = await db[m.AREAS].find_one(
            {"_id": area_id, "kind": "massif", "status": "active"}, {"geom": 1}
        )
        if area is None:
            raise AppError("not_found", 404, "Massif not found.")
        query["geom"] = {"$geoWithin": {"$geometry": area["geom"]}}

    by_name = [("name_normalized", 1), ("ele_m", -1), ("_id", 1)]
    order: list[tuple[str, int]]
    if sort == "distance":
        order = [("distance_m", 1), ("_id", 1)]
    elif sort == "name":
        order = by_name
    else:
        order = [("ele_m", -1), ("name_normalized", 1), ("_id", 1)]  # no altitude goes last

    pipeline: list[Document] = []
    if lon is not None and lat is not None:
        pipeline.append(
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [lon, lat]},
                    "distanceField": "distance_m",
                    "spherical": True,
                    "query": query,
                }
            }
        )
    else:
        pipeline.append({"$match": query})
    pipeline += [
        {"$sort": dict(order)},
        {"$skip": offset},
        {"$limit": limit},
        {"$project": {"name": 1, "ele_m": 1, "geom": 1, "distance_m": 1}},
    ]
    docs, total = await asyncio.gather(
        _collect(db, pipeline, limit), db[m.POIS].count_documents(query)
    )
    massifs = await asyncio.gather(*(_massif_of(db, d) for d in docs))
    items: list[PeakListItem] = []
    for doc, massif in zip(docs, massifs, strict=True):
        distance: Any = doc.get("distance_m")
        items.append(
            PeakListItem(
                id=str(doc["_id"]),
                name=doc["name"],
                ele_m=_rounded(doc.get("ele_m")),
                geometry=doc["geom"],
                massif=massif,
                distance_m=round(distance) if distance is not None else None,
            )
        )
    return PeakListPage(
        items=items, total=total, offset=offset, limit=limit, attribution=[OSM_ATTRIBUTION]
    )


async def _collect(db: Database, pipeline: list[Document], limit: int) -> list[Document]:
    return await (await db[m.POIS].aggregate(pipeline)).to_list(limit)
