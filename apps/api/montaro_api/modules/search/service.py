"""Building `search_documents` (`search_refresh`) and answering `GET /api/v1/search`."""

import math
import re
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

from pymongo import ReplaceOne
from shapely import STRtree, make_valid, prepare
from shapely.geometry import shape

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.search.schema import DOC_TYPES, SEARCH_DOCUMENTS
from montaro_api.modules.search.text import (
    search_normalize,
    similarity,
    trigrams,
    word_similarity,
)

TRAIL_BOOST = 1.0
AREA_BOOST = 1.0
POI_TOP_BOOST = 0.9
POI_BOOST = 0.6
POI_TOP_CATEGORIES = frozenset({"peak", "alpine_hut", "place"})
POI_ALIAS_TAGS = ("name:hu", "name:en", "name:de", "alt_name", "old_name", "loc_name")

PREFIX_BONUS = 0.2
NEAR_BONUS = 0.1
NEAR_RADIUS_M = 50_000
SIMILARITY_THRESHOLD = 0.2
# Candidates scored in Python, after the cheap trigram overlap in the database.
CANDIDATE_LIMIT = 300
BATCH = 1000
EARTH_RADIUS_M = 6_371_008.8


# --- refresh ---------------------------------------------------------------------------------


def _points(value: Any) -> list[list[float]]:
    if value and isinstance(value[0], (int, float)):
        return [value]
    return [p for item in value or [] for p in _points(item)]


def center_of(geom: Document | None) -> list[float] | None:
    """A representative point: the point itself, or the middle of the bounding box."""
    if not geom:
        return None
    points = _points(geom.get("coordinates"))
    if not points:
        return None
    lons = [p[0] for p in points]
    lats = [p[1] for p in points]
    return [float((min(lons) + max(lons)) / 2), float((min(lats) + max(lats)) / 2)]


def _texts(*values: Any) -> list[str]:
    """Distinct, non-empty texts, in order."""
    seen: list[str] = []
    for value in values:
        if isinstance(value, str) and value.strip() and value.strip() not in seen:
            seen.append(value.strip())
    return seen


def _rows(
    doc_type: str, ref_id: uuid.UUID, texts: list[str], base: Document, generation: str
) -> list[Document]:
    rows = []
    for index, text in enumerate(texts):
        normalized = search_normalize(text)
        if not normalized:
            continue
        rows.append(
            {
                "_id": f"{doc_type}:{ref_id}:{index}",
                "doc_type": doc_type,
                "ref_id": ref_id,
                "normalized": normalized,
                "trigrams": sorted(trigrams(normalized)),
                "generation": generation,
                **base,
            }
        )
    return rows


def trail_display_name(trail: Document) -> str | None:
    if trail.get("name"):
        return str(trail["name"])
    if trail.get("from_name") and trail.get("to_name"):
        return f"{trail['from_name']} – {trail['to_name']}"
    return None


async def _trail_rows(db: Database, generation: str) -> AsyncIterator[list[Document]]:
    cursor = db[m.TRAILS].find(
        {"status": "active"},
        {
            "slug": 1, "name": 1, "ref": 1, "from_name": 1, "to_name": 1, "marking": 1,
            "length_m": 1, "start_point": 1, "geom": 1,
        },
    )  # fmt: skip
    async for trail in cursor:
        texts = _texts(
            trail.get("name"), trail.get("ref"), trail.get("from_name"), trail.get("to_name")
        )
        name = trail_display_name(trail) or (texts[0] if texts else None)
        center = center_of(trail.get("start_point")) or center_of(trail.get("geom"))
        if not texts or name is None or center is None:
            continue
        marking = trail.get("marking")
        base = {
            "name": name,
            "slug": trail["slug"],
            "center": center,
            "boost": TRAIL_BOOST,
            "category": None,
            "subtitle": None,
            "marking": {
                "shape": marking.get("shape") or "unknown",
                "color": marking.get("color") or "unknown",
            }
            if marking
            else None,
            "length_m": trail.get("length_m"),
        }
        yield _rows("trail", trail["_id"], texts, base, generation)


class _Counties:
    """The active counties, loaded once, so each place finds its county locally instead of one
    database query per place (~80k round trips to Atlas made the refresh take hours)."""

    def __init__(self, rows: list[tuple[str, Any]]) -> None:
        self.names = [name for name, _ in rows]
        self.shapes = [shape for _, shape in rows]
        for item in self.shapes:
            prepare(item)
        self.tree = STRtree(self.shapes)

    @classmethod
    async def load(cls, db: Database) -> "_Counties":
        rows: list[tuple[str, Any]] = []
        cursor = db[m.AREAS].find({"kind": "county", "status": "active"}, {"name": 1, "geom": 1})
        async for area in cursor:
            if area.get("name") and area.get("geom"):
                try:
                    rows.append((area["name"], make_valid(shape(area["geom"]))))
                except (ValueError, TypeError, AttributeError):
                    continue
        return cls(rows)

    def name_of(self, point: Document | None) -> str | None:
        if not point or not self.shapes:
            return None
        try:
            geom = shape(point)
        except (ValueError, TypeError, AttributeError):
            return None
        for index in self.tree.query(geom, predicate="intersects"):
            return self.names[int(index)]
        return None


async def _poi_rows(db: Database, generation: str) -> AsyncIterator[list[Document]]:
    counties = await _Counties.load(db)
    cursor = db[m.POIS].find(
        {"status": "active", "name": {"$type": "string"}},
        {"name": 1, "category": 1, "geom": 1, "tags": 1},
    )
    async for poi in cursor:
        tags = poi.get("tags") or {}
        texts = _texts(poi["name"], *(tags.get(key) for key in POI_ALIAS_TAGS))
        center = center_of(poi.get("geom"))
        if not texts or center is None:
            continue
        base = {
            "name": poi["name"],
            "slug": None,
            "center": center,
            "boost": POI_TOP_BOOST if poi["category"] in POI_TOP_CATEGORIES else POI_BOOST,
            "category": poi["category"],
            "subtitle": counties.name_of(poi.get("geom")),
            "marking": None,
            "length_m": None,
        }
        yield _rows("poi", poi["_id"], texts, base, generation)


async def _area_rows(db: Database, generation: str) -> AsyncIterator[list[Document]]:
    cursor = db[m.AREAS].find({"status": "active"}, {"name": 1, "kind": 1, "geom": 1})
    async for area in cursor:
        center = center_of(area.get("geom"))
        if not area.get("name") or center is None:
            continue
        base = {
            "name": area["name"],
            "slug": None,
            "center": center,
            "boost": AREA_BOOST,
            "category": area["kind"],
            "subtitle": None,
            "marking": None,
            "length_m": None,
        }
        yield _rows("area", area["_id"], [area["name"]], base, generation)


async def search_refresh(db: Database) -> int:
    """Rebuilds `search_documents` from active trails, places and areas; returns the row count.

    Rows are upserted with a new generation and stale rows are deleted at the end, so searches
    running meanwhile keep finding results (like `REFRESH MATERIALIZED VIEW CONCURRENTLY`).
    """
    generation = uuid.uuid4().hex
    collection = db[SEARCH_DOCUMENTS]
    pending: list[ReplaceOne[Document]] = []
    count = 0
    for source in (_trail_rows, _poi_rows, _area_rows):
        async for rows in source(db, generation):
            pending += [ReplaceOne({"_id": row["_id"]}, row, upsert=True) for row in rows]
            count += len(rows)
            if len(pending) >= BATCH:
                await collection.bulk_write(pending, ordered=False)
                pending = []
    if pending:
        await collection.bulk_write(pending, ordered=False)
    await collection.delete_many({"generation": {"$ne": generation}})
    return count


# --- search ----------------------------------------------------------------------------------


def distance_m(a: list[float], b: tuple[float, float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


@dataclass
class Hit:
    row: Document
    score: float


def score_row(row: Document, query: str, near: tuple[float, float] | None) -> float:
    base = max(
        similarity(trigrams(query), set(row["trigrams"])), word_similarity(query, row["normalized"])
    )
    score = base * float(row["boost"])
    if str(row["normalized"]).startswith(query):
        score += PREFIX_BONUS
    if near is not None:
        score += NEAR_BONUS * max(0.0, 1 - distance_m(row["center"], near) / NEAR_RADIUS_M)
    return score


async def search(
    db: Database,
    query: str,
    types: tuple[str, ...] = DOC_TYPES,
    near: tuple[float, float] | None = None,
    limit: int = 10,
) -> list[Hit]:
    """The best `limit` hits, one per trail, place or area (its best-matching text)."""
    q = search_normalize(query)
    q_trigrams = sorted(trigrams(q))
    overlap = {"$size": {"$setIntersection": ["$trigrams", q_trigrams]}}
    pipeline: list[Document] = [
        {
            "$match": {
                "doc_type": {"$in": list(types)},
                "$or": [
                    {"trigrams": {"$in": q_trigrams}},
                    {"normalized": {"$regex": re.escape(q)}},
                ],
            }
        },
        {"$addFields": {"_overlap": overlap}},
        {
            "$addFields": {
                "_sim": {
                    "$divide": [
                        "$_overlap",
                        {
                            "$max": [
                                1,
                                {
                                    "$subtract": [
                                        {"$add": [{"$size": "$trigrams"}, len(q_trigrams)]},
                                        "$_overlap",
                                    ]
                                },
                            ]
                        },
                    ]
                },
                "_contains": {"$regexMatch": {"input": "$normalized", "regex": re.escape(q)}},
            }
        },
        {"$sort": {"_contains": -1, "_sim": -1, "_id": 1}},
        {"$limit": CANDIDATE_LIMIT},
    ]
    candidates = await (await db[SEARCH_DOCUMENTS].aggregate(pipeline)).to_list(None)

    best: dict[tuple[str, Any], Hit] = {}
    for row in candidates:
        contains = q in row["normalized"]
        sim = max(
            similarity(set(q_trigrams), set(row["trigrams"])), word_similarity(q, row["normalized"])
        )
        if not contains and sim < SIMILARITY_THRESHOLD:
            continue
        hit = Hit(row, score_row(row, q, near))
        key = (row["doc_type"], row["ref_id"])
        if key not in best or hit.score > best[key].score:
            best[key] = hit
    ranked = sorted(best.values(), key=lambda h: (-h.score, h.row["name"], str(h.row["ref_id"])))
    return ranked[:limit]


# --- massifs ----------------------------------------------------------------------------------

# Words that only say "mountains" in a massif's name ("Munții Făgăraș" is "Făgăraș").
MASSIF_PREFIX = re.compile(r"^(?:muntii|muntele|masivul|masivului|mountains?) ")


def _massif_key(name: str) -> str:
    return MASSIF_PREFIX.sub("", search_normalize(name)).strip()


async def find_massif(db: Database, places: list[str]) -> tuple[uuid.UUID, str] | None:
    """The massif named in the question ("Bucegi", "Munții Făgăraș", "Piatra Craiului"). Massifs
    are what hikers name, and the general search index does not hold them, so they are matched
    here by name: the whole name, without "Munții", one part of a double name ("Gurghiu"), or the
    name inside a longer one ("Parcul Natural Bucegi")."""
    massifs = await db[m.AREAS].find(
        {"kind": "massif", "status": "active"}, {"name": 1}
    ).to_list(None)
    keys = [(area, _massif_key(area["name"])) for area in massifs]
    for place in places:
        wanted = _massif_key(place)
        if not wanted:
            continue
        for area, key in keys:
            parts = [part.strip() for part in key.split(" - ")]
            # The massif's name as whole words inside the place ("Parcul Natural Bucegi").
            if wanted == key or wanted in parts or f" {key} " in f" {wanted} ":
                return area["_id"], str(area["name"])
    return None
