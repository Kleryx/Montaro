"""The page of a massif (#1035): a massif found by its slug, with the facts the page is made of.

Massifs have no stored slug: it is the name without diacritics, as lower case words joined by `-`,
without the generic first word ("Munții Făgăraș" gives `fagaras`). Two massifs with the same slug:
the first by name wins, so a slug always points at exactly one massif.
"""

import re
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.trails.schemas import MassifDetail, MassifHut
from montaro_api.modules.trails.service import _bbox

# Generic words in front of a massif's name that are not part of its slug.
_GENERIC_PREFIXES = ("muntii ", "muntele ", "masivul ", "depresiunea ")
HUT_CATEGORIES = ("alpine_hut", "wilderness_hut")
MAX_HUTS = 50
_NON_SLUG = re.compile(r"\s+")


def massif_slug(name: str) -> str:
    """`fagaras` for "Munții Făgăraș"; an empty text gives an empty slug."""
    text = normalize(name) or ""
    for prefix in _GENERIC_PREFIXES:
        if text.startswith(prefix) and len(text) > len(prefix):
            text = text[len(prefix) :]
            break
    return _NON_SLUG.sub("-", text)


async def massif_by_slug(db: Database, slug: str) -> Document:
    """The active massif with this slug, or `404 not_found`."""
    candidates = (
        await db[m.AREAS]
        .find({"kind": "massif", "status": "active"}, {"name": 1, "name_normalized": 1})
        .sort([("name_normalized", 1), ("_id", 1)])
        .to_list(None)
    )
    for candidate in candidates:
        if massif_slug(candidate["name"]) == slug:
            full: Document | None = await db[m.AREAS].find_one({"_id": candidate["_id"]})
            if full is not None:
                return full
    raise AppError("not_found", 404, "Massif not found.")


async def _trail_stats(db: Database, area_id: Any, activity: str) -> tuple[int, int | None]:
    """Number of active trails of the activity and the highest point any of them reaches."""
    rows = await db[m.TRAIL_AREAS].aggregate(
        [
            {"$match": {"area_id": area_id}},
            {
                "$lookup": {
                    "from": m.TRAILS,
                    "localField": "trail_id",
                    "foreignField": "_id",
                    "pipeline": [
                        {"$match": {"status": "active", "activity": activity}},
                        {"$project": {"max_ele_m": 1}},
                    ],
                    "as": "t",
                }
            },
            {"$unwind": "$t"},
            {"$group": {"_id": None, "n": {"$sum": 1}, "max_ele": {"$max": "$t.max_ele_m"}}},
        ]
    )
    async for row in rows:
        top = row["max_ele"]
        return row["n"], int(round(top)) if top is not None else None
    return 0, None


async def _huts(db: Database, geom: Document) -> list[MassifHut]:
    # Point-in-polygon by MongoDB (2dsphere), the replacement of ST_Contains.
    docs = (
        await db[m.POIS]
        .find(
            {
                "status": "active",
                "category": {"$in": list(HUT_CATEGORIES)},
                "geom": {"$geoWithin": {"$geometry": geom}},
            },
            {"name": 1, "category": 1, "ele_m": 1, "geom": 1},
        )
        .sort([("name_normalized", 1), ("_id", 1)])
        .limit(MAX_HUTS)
        .to_list(MAX_HUTS)
    )
    return [
        MassifHut(
            id=str(d["_id"]),
            category=d["category"],
            name=d.get("name"),
            ele_m=d.get("ele_m"),
            geometry=d["geom"],
        )
        for d in docs
    ]


async def massif_detail(db: Database, area: Document, activity: str = "hiking") -> MassifDetail:
    count, max_ele = await _trail_stats(db, area["_id"], activity)
    geom = area.get("geom")
    return MassifDetail(
        id=str(area["_id"]),
        slug=massif_slug(area["name"]),
        name=area["name"],
        bbox=_bbox(geom),
        trail_count=count,
        max_ele_m=max_ele,
        huts=await _huts(db, geom) if geom else [],
    )
