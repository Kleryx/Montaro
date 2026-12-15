"""Trail list: filters, sorting with stable cursors, and the shared `TrailSummary` mapping."""

import math
import re
import uuid
from dataclasses import dataclass, field
from typing import Any

from montaro_geo.running import running_duration_s  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import Cursor, encode_cursor
from montaro_api.core.text import normalize
from montaro_api.modules.photos.covers import covers_for
from montaro_api.modules.photos.schemas import Cover
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from montaro_api.modules.trails.accessibility import trail_accessibility, wheelchair_condition
from montaro_api.modules.trails.segments import trail_segments
from montaro_api.modules.trails.schemas import (
    AreaRef,
    DogPolicy,
    Gaps,
    Marking,
    ParentRef,
    StageRef,
    TrailDetail,
    TrailPoi,
    TrailSource,
    TrailSummary,
)

MAX_BBOX_SIDE_DEG = 2.0
TOTAL_ESTIMATE_CAP = 10_000
NEARBY_POI_M = 100
HUT_CATEGORIES = ("alpine_hut", "wilderness_hut", "shelter")
WATER_CATEGORIES = ("spring", "drinking_water")
SAC_ORDER = ("T1", "T2", "T3", "T4", "T5", "T6")
# Objective criteria of the `family` filter (not a promise that a trail suits anyone).
FAMILY_MAX_LENGTH_M = 8000
FAMILY_MAX_ASCENT_M = 400
FAMILY_SAC = ("T1", "T2")
FAMILY_MAX_EFFORT = 2
UNNAMED = {"ro": "Traseu fără nume", "en": "Unnamed trail"}
OSM_TYPES = {"r": "relation", "w": "way", "n": "node"}
NETWORKS = ("iwn", "nwn", "rwn", "lwn")
PUBLIC_TAGS = ("dog", "wheelchair", "generated_stage", "surface", "website")
OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"
DEM_ATTRIBUTION = (
    "Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
    "provided under COPERNICUS by the European Union and ESA; all rights reserved"
)

# Diacritics-insensitive regex classes for text that is not stored normalized.
_LETTER_CLASSES = {"a": "[aăâ]", "i": "[iî]", "s": "[sșş]", "t": "[tțţ]"}
_SEPARATORS = r"[\s\-–—.,;:/()'\"]+"


@dataclass
class TrailFilters:
    bbox: tuple[float, float, float, float] | None = None
    q: str | None = None
    activity: str = "hiking"
    length_min: int | None = None
    length_max: int | None = None
    ascent_min: int | None = None
    ascent_max: int | None = None
    duration_min: int | None = None
    duration_max: int | None = None
    effort: list[int] = field(default_factory=list)
    sac_max: str | None = None
    include_unknown: bool = True
    marking_shape: list[str] = field(default_factory=list)
    marking_color: list[str] = field(default_factory=list)
    area_id: uuid.UUID | None = None
    loop: bool | None = None
    has_hut: bool = False
    has_water: bool = False
    family: bool = False
    dog: str | None = None
    wheelchair: bool = False
    sort: str = "relevance"
    near: tuple[float, float] | None = None


def invalid(field_name: str, issue: str = "invalid") -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field_name, "issue": issue}]},
    )


def parse_bbox(value: str) -> tuple[float, float, float, float]:
    try:
        west, south, east, north = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise invalid("bbox") from exc
    numbers = (west, south, east, north)
    if not all(math.isfinite(n) for n in numbers):
        raise invalid("bbox")
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise invalid("bbox")
    if east - west > MAX_BBOX_SIDE_DEG or north - south > MAX_BBOX_SIDE_DEG:
        raise AppError(
            "bbox_too_large",
            422,
            "The area is too large.",
            {"max_side_deg": MAX_BBOX_SIDE_DEG},
        )
    return numbers


def parse_near(value: str) -> tuple[float, float]:
    try:
        lon, lat = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise invalid("near") from exc
    if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
        raise invalid("near")
    return lon, lat


def _loose_pattern(normalized: str) -> str:
    """Regex matching `normalized` inside raw text, ignoring diacritics, case and punctuation."""
    parts = []
    for word in normalized.split(" "):
        parts.append("".join(_LETTER_CLASSES.get(c, re.escape(c)) for c in word))
    return _SEPARATORS.join(parts)


async def _trail_ids_near_pois(db: Database, categories: tuple[str, ...]) -> set[Any]:
    poi_ids = await db[m.POIS].distinct(
        "_id", {"category": {"$in": categories}, "status": "active"}
    )
    if not poi_ids:
        return set()
    return set(
        await db[m.TRAIL_POIS].distinct(
            "trail_id",
            {"poi_id": {"$in": poi_ids}, "distance_from_trail_m": {"$lte": NEARBY_POI_M}},
        )
    )


# Named places a trail passes by, searched together with the trail's own name: "Negoiu" finds the
# ridge trail over Vf. Negoiu even though its name does not mention the peak.
PASSED_PLACE_CATEGORIES = (
    "peak",
    "saddle",
    "alpine_hut",
    "wilderness_hut",
    "shelter",
    "lake",
    "waterfall",
    "viewpoint",
)


# Words that say what kind of place it is ("Vf. Negoiu", "Vârful Negoiu", "Cabana Omu"). OSM
# often names the place without them ("Negoiu"), so they are left out when places are matched.
# When one of them is typed, only that kind of place counts.
_PEAK = ("peak",)
_HUT = ("alpine_hut", "wilderness_hut")
_REFUGE = ("wilderness_hut", "shelter")
PLACE_KIND_WORDS: dict[str, tuple[str, ...]] = {
    **dict.fromkeys(("v", "vf", "varf", "varful", "varfu"), _PEAK),
    **dict.fromkeys(("cab", "cabana"), _HUT),
    **dict.fromkeys(("ref", "refugiu", "refugiul"), _REFUGE),
    **dict.fromkeys(("lac", "lacul"), ("lake",)),
    **dict.fromkeys(("sa", "saua"), ("saddle",)),
}


async def _trail_ids_passing_place(db: Database, nq: str) -> list[Any]:
    """Trails within NEARBY_POI_M of a mountain place whose name has every word searched for."""
    words = [w for w in nq.split() if w not in PLACE_KIND_WORDS]
    if not words or sum(len(w) for w in words) < 3:
        return []
    kinds = [PLACE_KIND_WORDS[w] for w in nq.split() if w in PLACE_KIND_WORDS]
    categories = kinds[0] if kinds else PASSED_PLACE_CATEGORIES
    poi_ids = await db[m.POIS].distinct(
        "_id",
        {
            "$and": [{"name_normalized": {"$regex": rf"(^| ){re.escape(w)}"}} for w in words],
            "category": {"$in": categories},
            "status": "active",
        },
    )
    if not poi_ids:
        return []
    return await db[m.TRAIL_POIS].distinct(
        "trail_id",
        {"poi_id": {"$in": poi_ids[:200]}, "distance_from_trail_m": {"$lte": NEARBY_POI_M}},
    )


async def _trail_ids_with_forbidden_way(db: Database) -> set[Any]:
    """Trails with at least one member way tagged `dog=no` (SQL: join of members and ways)."""
    way_ids = await db[m.TRAIL_WAYS].distinct("_id", {"tags.dog": "no"})
    if not way_ids:
        return set()
    return set(await db[m.TRAIL_WAY_MEMBERS].distinct("trail_id", {"way_id": {"$in": way_ids}}))


async def build_query(db: Database, f: TrailFilters) -> Document:
    query: Document = {"status": "active", "activity": f.activity}
    if f.bbox:
        west, south, east, north = f.bbox
        ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
        query["geom"] = {
            "$geoIntersects": {"$geometry": {"type": "Polygon", "coordinates": [ring]}}
        }
    for name, low, high in (
        ("length_m", f.length_min, f.length_max),
        ("ascent_m", f.ascent_min, f.ascent_max),
        ("duration_s", f.duration_min, f.duration_max),
    ):
        bounds = {}
        if low is not None:
            bounds["$gte"] = low
        if high is not None:
            bounds["$lte"] = high
        if bounds:
            query[name] = bounds
    if f.effort:
        query["effort"] = {"$in": sorted(set(f.effort))}
    if f.sac_max:
        allowed: list[Any] = list(SAC_ORDER[: SAC_ORDER.index(f.sac_max) + 1])
        if f.include_unknown:
            allowed.append(None)  # also matches a missing field
        query["sac_scale_max"] = {"$in": allowed}
    if f.marking_shape:
        query["marking.shape"] = {"$in": sorted(set(f.marking_shape))}
    if f.marking_color:
        query["marking.color"] = {"$in": sorted(set(f.marking_color))}
    if f.loop is not None:
        query["is_loop"] = f.loop

    restrict: set[Any] | None = None
    if f.area_id:
        restrict = set(await db[m.TRAIL_AREAS].distinct("trail_id", {"area_id": f.area_id}))
    for wanted, categories in ((f.has_hut, HUT_CATEGORIES), (f.has_water, WATER_CATEGORIES)):
        if wanted:
            ids = await _trail_ids_near_pois(db, categories)
            restrict = ids if restrict is None else restrict & ids
    if restrict is not None:
        query["_id"] = {"$in": list(restrict)}

    conditions: list[Document] = []
    if f.family:
        # Unknown values never match a comparison, so they exclude the trail.
        conditions += [
            {"length_m": {"$lte": FAMILY_MAX_LENGTH_M}},
            {"ascent_m": {"$lte": FAMILY_MAX_ASCENT_M}},
            {"sac_scale_max": {"$in": list(FAMILY_SAC)}},
            {"effort": {"$gte": 1, "$lte": FAMILY_MAX_EFFORT}},
        ]
    if f.dog == "allowed":
        forbidden = await _trail_ids_with_forbidden_way(db)
        conditions.append({"tags.dog": {"$ne": "no"}})
        if forbidden:
            conditions.append({"_id": {"$nin": list(forbidden)}})
    if f.wheelchair:
        conditions.append(await wheelchair_condition(db))
    if conditions:
        query["$and"] = conditions

    if f.q:
        nq = normalize(f.q) or ""
        loose = {"$regex": _loose_pattern(nq), "$options": "i"}
        query["$or"] = [
            {"name_normalized": {"$regex": re.escape(nq)}},
            {"ref": loose},
            {"from_name": loose},
            {"to_name": loose},
        ]
        passing = await _trail_ids_passing_place(db, nq)
        if passing:
            query["$or"].append({"_id": {"$in": passing}})
    return query


# --- sorting ---------------------------------------------------------------------------------


def _null_flag(path: str) -> Document:
    return {"$cond": [{"$eq": [{"$ifNull": [path, None]}, None]}, 1, 0]}


def sort_keys(f: TrailFilters) -> tuple[Document, list[tuple[str, int]]]:
    """Computed sort fields (never null) and their directions; `_id` ascending breaks ties."""
    if f.sort == "distance":
        return {}, [("_dist", 1)]
    if f.sort == "popularity":
        # The number of people who saved the trail (`_pop`, from the lookup in `list_trails`).
        # Trails nobody saved come last, in name order; nothing is ranked by a made-up score.
        return {"_v": {"$ifNull": [{"$first": "$_pop.n"}, 0]}}, [("_v", -1)]
    if f.sort in ("length_asc", "length_desc", "ascent_asc", "ascent_desc", "duration_asc", "duration_desc"):
        path = {"length": "$length_m", "ascent": "$ascent_m", "duration": "$duration_s"}[
            f.sort.split("_")[0]
        ]
        direction = 1 if f.sort.endswith("asc") else -1
        # Unknown values always come last, whatever the direction.
        fields = {"_n": _null_flag(path), "_v": {"$ifNull": [path, 0]}}
        return fields, [("_n", 1), ("_v", direction)]
    fields = {"_n": _null_flag("$name_normalized"), "_v": {"$ifNull": ["$name_normalized", ""]}}
    keys = [("_n", 1), ("_v", 1)]
    if f.q:
        nq = re.escape(normalize(f.q) or "")
        fields["_r"] = {
            "$switch": {
                "branches": [
                    {"case": {"$eq": ["$name_normalized", normalize(f.q)]}, "then": 0},
                    {"case": _regex("$name_normalized", f"^{nq}"), "then": 1},
                    {"case": _regex("$name_normalized", f"(^| ){nq}"), "then": 2},
                    {"case": _regex("$name_normalized", nq), "then": 3},
                ],
                "default": 4,
            }
        }
        keys = [("_r", 1), *keys]
    return fields, keys


def _regex(path: str, pattern: str) -> Document:
    return {"$regexMatch": {"input": {"$ifNull": [path, ""]}, "regex": pattern}}


def _after(keys: list[tuple[str, int]], cursor: Cursor) -> Document:
    if not isinstance(cursor.k, list) or len(cursor.k) != len(keys):
        raise invalid("cursor")
    try:
        last_id = uuid.UUID(cursor.id)
    except ValueError as exc:
        raise invalid("cursor") from exc
    values = [*cursor.k, last_id]
    names = [*keys, ("_id", 1)]
    branches = []
    for i, (name, direction) in enumerate(names):
        clause: Document = {n: values[j] for j, (n, _) in enumerate(names[:i])}
        clause[name] = {"$gt" if direction == 1 else "$lt": values[i]}
        branches.append(clause)
    return {"$or": branches}


@dataclass
class TrailPageResult:
    trails: list[Document]
    next_cursor: str | None
    total_estimate: int


async def list_trails(
    db: Database, f: TrailFilters, limit: int, cursor: Cursor | None
) -> TrailPageResult:
    if f.sort == "distance" and f.near is None:
        raise AppError("near_required", 422, "Sorting by distance needs `near`.")
    query = await build_query(db, f)
    fields, keys = sort_keys(f)
    pipeline: list[Document] = []
    if f.sort == "distance":
        if f.near is None:
            raise AppError("near_required", 422, "Sorting by distance needs `near`.")
        pipeline.append(
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": list(f.near)},
                    "distanceField": "_dist",
                    "key": "start_point",
                    "query": query,
                    "spherical": True,
                }
            }
        )
        count_query = {**query, "start_point.type": "Point"}
    else:
        pipeline.append({"$match": query})
        count_query = query
    # The geometry is only needed for the bbox of the returned page.
    pipeline.append({"$project": {"geom": 0, "tags": 0}})
    if f.sort == "popularity":
        pipeline.append(
            {
                "$lookup": {
                    "from": SAVED_TRAILS,
                    "let": {"trail": "$_id"},
                    "pipeline": [
                        {"$match": {"$expr": {"$eq": ["$trail_id", "$$trail"]}}},
                        {"$count": "n"},
                    ],
                    "as": "_pop",
                }
            }
        )
    if fields:
        pipeline.append({"$addFields": fields})
    if cursor is not None:
        pipeline.append({"$match": _after(keys, cursor)})
    pipeline += [{"$sort": dict([*keys, ("_id", 1)])}, {"$limit": limit + 1}]

    docs = await (await db[m.TRAILS].aggregate(pipeline)).to_list(limit + 1)
    next_cursor = None
    if len(docs) > limit:
        docs = docs[:limit]
        last = docs[-1]
        next_cursor = encode_cursor([last[name] for name, _ in keys], last["_id"])
    total = await db[m.TRAILS].count_documents(count_query, limit=TOTAL_ESTIMATE_CAP + 1)
    return TrailPageResult(docs, next_cursor, min(total, TOTAL_ESTIMATE_CAP))


# --- summaries -------------------------------------------------------------------------------


def _bbox(geom: Document | None) -> list[float] | None:
    if not geom:
        return None
    points: list[list[float]] = []

    def walk(value: Any) -> None:
        if value and isinstance(value[0], (int, float)):
            points.append(value)
        else:
            for item in value:
                walk(item)

    walk(geom.get("coordinates") or [])
    if not points:
        return None
    lons = [p[0] for p in points]
    lats = [p[1] for p in points]
    return [min(lons), min(lats), max(lons), max(lats)]


def display_name(trail: Document, locale: str) -> str:
    if trail.get("name"):
        return str(trail["name"])
    if trail.get("from_name") and trail.get("to_name"):
        return f"{trail['from_name']} – {trail['to_name']}"
    return UNNAMED.get(locale, UNNAMED["ro"])


def dog_policy(trail: Document, forbidden_by_way: bool = False) -> DogPolicy:
    """From OSM `dog` tags only: `no` on the relation or on a member way wins, then yes/leashed."""
    value = (trail.get("tags") or {}).get("dog")
    if value == "no" or forbidden_by_way:
        return "forbidden"
    if value == "yes":
        return "allowed"
    if value == "leashed":
        return "leashed"
    return "unknown"


def to_summary(
    trail: Document,
    areas: list[Document],
    locale: str = "ro",
    forbidden_by_way: bool = False,
) -> TrailSummary:
    marking = trail.get("marking")
    return TrailSummary(
        id=str(trail["_id"]),
        slug=trail["slug"],
        name=display_name(trail, locale),
        from_name=trail.get("from_name"),
        to_name=trail.get("to_name"),
        ref=trail.get("ref"),
        activity=trail["activity"],
        marking=Marking(
            shape=marking.get("shape") or "unknown",
            color=marking.get("color") or "unknown",
            raw=marking.get("raw"),
        )
        if marking
        else None,
        length_m=trail.get("length_m"),
        ascent_m=trail.get("ascent_m"),
        descent_m=trail.get("descent_m"),
        duration_s=trail.get("duration_s"),
        effort=trail.get("effort"),
        sac_scale_max=trail.get("sac_scale_max"),
        dog_policy=dog_policy(trail, forbidden_by_way),
        is_loop=trail.get("is_loop"),
        start=trail.get("start_point"),
        bbox=trail.get("bbox") or _bbox(trail.get("geom")),
        areas=[AreaRef(id=str(a["_id"]), kind=a["kind"], name=a.get("name")) for a in areas],
        status="retired" if trail.get("status") == "retired" else "active",
    )


async def _forbidden_among(db: Database, trail_ids: list[Any]) -> set[Any]:
    """Of these trails, the ones with a member way tagged `dog=no`."""
    members = await db[m.TRAIL_WAY_MEMBERS].find({"trail_id": {"$in": trail_ids}}).to_list(None)
    if not members:
        return set()
    way_ids = list({member["way_id"] for member in members})
    banned = set(
        await db[m.TRAIL_WAYS].distinct("_id", {"_id": {"$in": way_ids}, "tags.dog": "no"})
    )
    return {member["trail_id"] for member in members if member["way_id"] in banned}


async def summaries(db: Database, trails: list[Document], locale: str) -> list[TrailSummary]:
    """Summaries for a page of trails: loads their areas and bounding boxes in two queries."""
    ids = [t["_id"] for t in trails]
    # The bbox is computed in the database: a trail's full geometry is large and slow to send.
    points = {
        "$reduce": {
            "input": {"$ifNull": ["$geom.coordinates", []]},
            "initialValue": [],
            "in": {"$concatArrays": ["$$value", "$$this"]},
        }
    }
    lons = {"$map": {"input": "$$p", "as": "c", "in": {"$arrayElemAt": ["$$c", 0]}}}
    lats = {"$map": {"input": "$$p", "as": "c", "in": {"$arrayElemAt": ["$$c", 1]}}}
    bbox = {
        "$let": {
            "vars": {"p": points},
            "in": {
                "$cond": [
                    {"$gt": [{"$size": "$$p"}, 0]},
                    [{"$min": lons}, {"$min": lats}, {"$max": lons}, {"$max": lats}],
                    None,
                ]
            },
        }
    }
    extras = {
        doc["_id"]: doc
        async for doc in await db[m.TRAILS].aggregate(
            [
                {"$match": {"_id": {"$in": ids}}},
                {"$project": {"bbox": bbox, "tags.dog": 1}},
            ]
        )
    }
    forbidden = await _forbidden_among(db, ids)
    links = await db[m.TRAIL_AREAS].find({"trail_id": {"$in": ids}}).to_list(None)
    area_ids = list({link["area_id"] for link in links})
    areas = {
        a["_id"]: a
        for a in await db[m.AREAS]
        .find({"_id": {"$in": area_ids}, "status": "active"}, {"kind": 1, "name": 1})
        .sort("name_normalized", 1)
        .to_list(None)
    }
    by_trail: dict[Any, list[Document]] = {}
    for link in links:
        if link["area_id"] in areas:
            by_trail.setdefault(link["trail_id"], []).append(areas[link["area_id"]])
    covers = await covers_for(db, ids)
    result = []
    for trail in trails:
        trail_areas = sorted(by_trail.get(trail["_id"], []), key=lambda a: a.get("name") or "")
        extra = extras.get(trail["_id"], {})
        full = {**trail, "bbox": extra.get("bbox"), "tags": extra.get("tags") or trail.get("tags")}
        summary = to_summary(full, trail_areas, locale, trail["_id"] in forbidden)
        summary.cover = covers.get(trail["_id"])
        result.append(summary)
    return result


async def massif_counts(db: Database, activity: str = "hiking") -> list[tuple[Document, int]]:
    """Active massifs with their number of active trails of the activity (the count of the list)."""
    # Only the names: a massif's outline can be megabytes and is not needed here.
    massifs = await db[m.AREAS].find(
        {"kind": "massif", "status": "active"}, {"name": 1, "name_normalized": 1}
    ).to_list(None)
    if not massifs:
        return []
    rows = await db[m.TRAIL_AREAS].aggregate(
        [
            {"$match": {"area_id": {"$in": [a["_id"] for a in massifs]}}},
            {
                "$lookup": {
                    "from": m.TRAILS,
                    "localField": "trail_id",
                    "foreignField": "_id",
                    "pipeline": [{"$project": {"status": 1, "activity": 1}}],
                    "as": "t",
                }
            },
            {"$match": {"t": {"$elemMatch": {"status": "active", "activity": activity}}}},
            {"$group": {"_id": "$area_id", "n": {"$sum": 1}}},
        ]
    )
    counts = {row["_id"]: row["n"] async for row in rows}
    massifs.sort(key=lambda a: a["name_normalized"])
    return [(a, counts.get(a["_id"], 0)) for a in massifs]


async def get_active_trail_by_slug(db: Database, slug: str) -> Document:
    """The trail, or `404 not_found` (missing or hidden), or `410 trail_retired`."""
    trail = await db[m.TRAILS].find_one({"slug": slug})
    if trail is None or trail.get("status") == "hidden":
        raise AppError("not_found", 404, "Trail not found.")
    if trail.get("status") == "retired":
        retired_at = trail.get("retired_at")
        raise AppError(
            "trail_retired",
            410,
            "This trail was retired.",
            {
                "retired_at": retired_at.isoformat().replace("+00:00", "Z") if retired_at else None,
                "name": trail.get("name"),
                "osm_url": osm_url(trail),
            },
        )
    return trail


def osm_url(trail: Document) -> str:
    osm_type = OSM_TYPES.get(trail.get("osm_type", "r"), "relation")
    return f"https://www.openstreetmap.org/{osm_type}/{trail['osm_id']}"


def trail_etag(trail: Document, locale: str, cover: Cover | None = None) -> str:
    """Changes with `updated_at`, the locale (which picks the fallback name) and the cover."""
    stamp = trail.get("updated_at")
    millis = int(stamp.timestamp() * 1000) if stamp else 0
    photo = cover.photo_id.hex[:12] if cover else "none"
    return f'W/"{trail["_id"].hex}-{millis}-{locale}-{photo}"'


def etag_matches(header: str | None, etag: str) -> bool:
    """`If-None-Match` comparison (weak): any listed tag equal to `etag`, or `*`."""
    if not header:
        return False
    wanted = etag.removeprefix("W/")
    for candidate in header.split(","):
        candidate = candidate.strip()
        if candidate == "*" or candidate.removeprefix("W/") == wanted:
            return True
    return False


async def _trail_pois(db: Database, trail_id: Any) -> list[TrailPoi]:
    links = {
        link["poi_id"]: link
        for link in await db[m.TRAIL_POIS].find({"trail_id": trail_id}).to_list(None)
    }
    if not links:
        return []
    pois = await db[m.POIS].find({"_id": {"$in": list(links)}, "status": "active"}).to_list(None)
    result = []
    for poi in pois:
        link = links[poi["_id"]]
        ele = poi.get("ele_m")
        result.append(
            TrailPoi(
                id=str(poi["_id"]),
                category=poi["category"],
                name=poi.get("name"),
                ele_m=round(ele) if ele is not None else None,
                distance_along_m=link["distance_along_m"],
                distance_from_trail_m=link["distance_from_trail_m"],
                geometry=poi["geom"],
            )
        )
    return sorted(result, key=lambda p: (p.distance_along_m, p.id))


async def _stages(db: Database, trail: Document, locale: str) -> list[StageRef]:
    docs = (
        await db[m.TRAILS]
        .find({"parent_id": trail["_id"], "status": "active"})
        .sort([("stage_number", 1), ("slug", 1)])
        .to_list(None)
    )
    return [
        StageRef(
            slug=doc["slug"],
            name=display_name(doc, locale),
            stage_number=doc.get("stage_number"),
            length_m=doc.get("length_m"),
        )
        for doc in docs
    ]


async def _parent(db: Database, trail: Document, locale: str) -> ParentRef | None:
    if not trail.get("parent_id"):
        return None
    doc = await db[m.TRAILS].find_one({"_id": trail["parent_id"], "status": "active"})
    return ParentRef(slug=doc["slug"], name=display_name(doc, locale)) if doc else None


async def trail_detail(db: Database, trail: Document, locale: str) -> TrailDetail:
    summary = (await summaries(db, [trail], locale))[0]
    elevations = (trail.get("min_ele_m"), trail.get("max_ele_m"), trail.get("ascent_m"))
    network = trail.get("network")
    raw_tags = trail.get("tags") or {}
    pois = await _trail_pois(db, trail["_id"])
    # A trail composed of marked trails (an approved summit ascent) credits the first of them.
    source = trail
    if trail.get("composed_of"):
        source = await db[m.TRAILS].find_one(
            {"_id": trail["composed_of"][0]}, {"osm_type": 1, "osm_id": 1}
        ) or trail
    return TrailDetail(
        **summary.model_dump(),
        description=trail.get("description"),
        website=trail.get("website"),
        operator=trail.get("operator"),
        network=network if network in NETWORKS else None,
        min_ele_m=trail.get("min_ele_m"),
        max_ele_m=trail.get("max_ele_m"),
        duration_reverse_s=trail.get("duration_reverse_s"),
        duration_running_s=running_duration_s(
            trail.get("length_m"), trail.get("ascent_m"), trail.get("descent_m")
        ),
        direction_confidence=trail.get("direction_confidence") or "unknown",
        osm_direction_reversed=bool(trail.get("osm_direction_reversed")),
        gaps=Gaps(count=trail.get("gap_count") or 0, length_m=trail.get("gap_length_m") or 0),
        accessibility=await trail_accessibility(db, trail),
        geometry=trail.get("geom"),
        pois=pois,
        segments=await trail_segments(db, trail, pois),
        stages=await _stages(db, trail, locale),
        parent=await _parent(db, trail, locale),
        source=TrailSource(
            type="osm",
            osm_type=OSM_TYPES.get(source["osm_type"], "relation"),
            osm_id=source["osm_id"],
            osm_url=osm_url(source),
            osm_timestamp=trail.get("osm_timestamp"),
            imported_at=trail.get("imported_at"),
        ),
        attribution=[
            OSM_ATTRIBUTION,
            *([DEM_ATTRIBUTION] if any(v is not None for v in elevations) else []),
        ],
        tags={key: raw_tags[key] for key in PUBLIC_TAGS if key in raw_tags},
    )
