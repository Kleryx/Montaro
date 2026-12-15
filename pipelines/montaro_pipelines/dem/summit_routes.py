"""Proposed ascents to a peak, composed only of the ways of active marked trails.

For a peak, the ways of the marked trails around it become a graph (one edge per pair of
consecutive OSM vertices). The shortest path from the peak to each hut and to each end of a
marked trail nearby is an ascent candidate. A few distinct ones are kept, with their profile
from the Copernicus DEM, the time by DIN 33466 and the marked trails they follow, in order.

Nothing here is invented: every metre lies on a way that belongs to an active marked trail.
Ways marked closed in OSM (`access=no`, `disused`, a name with "closed"/"închis") are left out.
The proposals stay `proposed` until an editor approves them in the admin.
"""

import hashlib
import heapq
import math
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import montaro_api.core.models as m
from montaro_api.modules.summit_routes.schema import SUMMIT_ROUTES
from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]
from pymongo.database import Database

from montaro_pipelines.dem.profiles import Sampler, compute_profile

Document = dict[str, Any]
Node = tuple[float, float]

SEARCH_RADIUS_M = 15_000
START_RADIUS_M = 12_000
SNAP_M = 150
MIN_START_DISTANCE_M = 600
MAX_ROUTE_M = 25_000
MAX_ROUTES = 4
MAX_HUT_ROUTES = 2
MAX_TRAILHEAD_ROUTES = 2
#: Two candidates sharing more than this share of the shorter one are the same ascent.
OVERLAP_MAX = 0.7
MIN_LEG_M = 80
PROFILE_STEP = 2  # keep every 2nd sample (40 m) in the stored profile

CLOSED_WORDS = ("closed", "inchis", "închis", "disused", "abandoned")
SAC_ORDER = (
    "hiking",
    "mountain_hiking",
    "demanding_mountain_hiking",
    "alpine_hiking",
    "demanding_alpine_hiking",
    "difficult_alpine_hiking",
)
SAC_LABEL = dict(zip(SAC_ORDER, ("T1", "T2", "T3", "T4", "T5", "T6"), strict=True))


def _distance_m(a: Node, b: Node) -> float:
    """Haversine distance; enough precision for edges a few metres long."""
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * 6_371_008.8 * math.asin(math.sqrt(h))


def _node(coord: Sequence[float]) -> Node:
    return (round(float(coord[0]), 7), round(float(coord[1]), 7))


def _closed(way: Document) -> bool:
    tags = way.get("tags") or {}
    if tags.get("access") in ("no", "private") or tags.get("foot") == "no":
        return True
    text = " ".join(str(tags.get(k, "")) for k in ("name", "note", "description")).lower()
    return any(word in text for word in CLOSED_WORDS) or "disused" in tags


@dataclass(slots=True)
class Graph:
    edges: dict[Node, list[tuple[Node, float, int]]] = field(default_factory=dict)
    way_trails: dict[int, list[uuid.UUID]] = field(default_factory=dict)
    way_sac: dict[int, str | None] = field(default_factory=dict)

    def add_line(self, coords: Sequence[Sequence[float]], way_id: int) -> None:
        nodes = [_node(c) for c in coords]
        for a, b in zip(nodes, nodes[1:], strict=False):
            if a == b:
                continue
            d = _distance_m(a, b)
            self.edges.setdefault(a, []).append((b, d, way_id))
            self.edges.setdefault(b, []).append((a, d, way_id))

    def nearest(self, point: Sequence[float], max_m: float = SNAP_M) -> Node | None:
        target = (float(point[0]), float(point[1]))
        best: tuple[float, Node] | None = None
        for node in self.edges:
            if abs(node[0] - target[0]) > 0.01 or abs(node[1] - target[1]) > 0.01:
                continue
            d = _distance_m(node, target)
            if d <= max_m and (best is None or d < best[0]):
                best = (d, node)
        return best[1] if best else None


def _dijkstra(graph: Graph, source: Node, limit_m: float) -> tuple[dict[Node, float], dict[Node, tuple[Node, int]]]:
    dist: dict[Node, float] = {source: 0.0}
    prev: dict[Node, tuple[Node, int]] = {}
    heap: list[tuple[float, Node]] = [(0.0, source)]
    while heap:
        d, node = heapq.heappop(heap)
        if d > dist.get(node, math.inf) or d > limit_m:
            continue
        for nxt, w, way in graph.edges.get(node, ()):
            nd = d + w
            if nd < dist.get(nxt, math.inf):
                dist[nxt] = nd
                prev[nxt] = (node, way)
                heapq.heappush(heap, (nd, nxt))
    return dist, prev


def _path(prev: dict[Node, tuple[Node, int]], source: Node, target: Node) -> list[tuple[Node, int | None]]:
    """Nodes from `target` (the start) to `source` (the peak), each with the way that reaches it."""
    out: list[tuple[Node, int | None]] = []
    node = target
    while node != source:
        before, way = prev[node]
        out.append((node, way))
        node = before
    out.append((source, None))
    return out


@dataclass(slots=True)
class Start:
    kind: str  # hut | trailhead
    key: str
    name: str | None
    point: Node
    poi_id: uuid.UUID | None = None


def load_graph(db: Database[Document], peak_point: Node) -> tuple[Graph, list[Document]]:
    near = {"$nearSphere": {"$geometry": {"type": "Point", "coordinates": list(peak_point)}, "$maxDistance": SEARCH_RADIUS_M}}
    trails = list(
        db[m.TRAILS].find(
            {"geom": near, "status": "active", "activity": "hiking", "marking": {"$ne": None}},
            {"name": 1, "slug": 1, "marking": 1, "length_m": 1, "from_name": 1, "to_name": 1,
             "start_point": 1, "end_point": 1, "parent_id": 1},
        ).limit(400)
    )
    trails = [t for t in trails if not t.get("parent_id")]  # stages repeat their parent
    graph = Graph()
    by_id = {t["_id"]: t for t in trails}
    for member in db[m.TRAIL_WAY_MEMBERS].find({"trail_id": {"$in": list(by_id)}}, {"trail_id": 1, "way_id": 1}):
        graph.way_trails.setdefault(member["way_id"], []).append(member["trail_id"])
    for way in db[m.TRAIL_WAYS].find({"_id": {"$in": list(graph.way_trails)}}, {"geom": 1, "tags": 1, "sac_scale": 1}):
        if _closed(way) or not way.get("geom"):
            graph.way_trails.pop(way["_id"], None)
            continue
        graph.way_sac[way["_id"]] = way.get("sac_scale")
        geom = way["geom"]
        lines = geom["coordinates"] if geom["type"] == "MultiLineString" else [geom["coordinates"]]
        for line in lines:
            graph.add_line(line, way["_id"])
    return graph, trails


def find_starts(db: Database[Document], peak: Document, trails: list[Document]) -> list[Start]:
    point = peak["geom"]["coordinates"]
    near = {"$nearSphere": {"$geometry": {"type": "Point", "coordinates": point}, "$maxDistance": START_RADIUS_M}}
    starts: list[Start] = []
    for hut in db[m.POIS].find(
        {"geom": near, "category": {"$in": ["alpine_hut", "wilderness_hut"]}, "status": "active", "name": {"$ne": None}},
        {"name": 1, "geom": 1},
    ).limit(40):
        starts.append(Start("hut", f"poi:{hut['_id']}", hut["name"], _node(hut["geom"]["coordinates"]), hut["_id"]))
    for trail in trails:
        for end, name in (("start_point", "from_name"), ("end_point", "to_name")):
            p = trail.get(end)
            if p and p.get("coordinates") and _distance_m(_node(p["coordinates"]), _node(point)) <= START_RADIUS_M:
                node = _node(p["coordinates"])
                starts.append(Start("trailhead", f"pt:{node[0]:.4f},{node[1]:.4f}", trail.get(name), node))
    # At one spot, prefer the plain name ("Cabana Negoiu") to a variant ("… (clădirea veche)").
    starts.sort(key=lambda s: (s.kind != "hut", "(" in (s.name or ""), s.name is None))
    return starts


def _overlap(a: set[tuple[Node, Node]], b: set[tuple[Node, Node]]) -> float:
    return len(a & b) / max(1, min(len(a), len(b)))


@dataclass(slots=True)
class Candidate:
    start: Start
    nodes: list[Node]
    ways: list[int | None]
    length_m: float
    edges: set[tuple[Node, Node]]


def candidates(graph: Graph, peak_node: Node, starts: list[Start]) -> list[Candidate]:
    dist, prev = _dijkstra(graph, peak_node, MAX_ROUTE_M)
    found: list[Candidate] = []
    seen_nodes: set[Node] = set()
    for start in starts:
        node = graph.nearest(start.point)
        if node is None or node not in dist or node in seen_nodes:
            continue
        if dist[node] < MIN_START_DISTANCE_M:
            continue
        seen_nodes.add(node)
        path = _path(prev, peak_node, node)
        nodes = [n for n, _ in path]
        ways = [w for _, w in path]
        edges = {tuple(sorted(pair)) for pair in zip(nodes, nodes[1:], strict=False)}  # type: ignore[misc]
        found.append(Candidate(start, nodes, ways, dist[node], edges))  # type: ignore[arg-type]
    found.sort(key=lambda c: c.length_m)
    chosen: list[Candidate] = []
    quota = {"hut": MAX_HUT_ROUTES, "trailhead": MAX_TRAILHEAD_ROUTES}
    for cand in found:
        if quota[cand.start.kind] <= 0:
            continue
        if any(_overlap(cand.edges, c.edges) > OVERLAP_MAX for c in chosen):
            continue
        chosen.append(cand)
        quota[cand.start.kind] -= 1
        if len(chosen) >= MAX_ROUTES:
            break
    return chosen


def legs(graph: Graph, cand: Candidate, trails_by_id: dict[uuid.UUID, Document]) -> list[Document]:
    """The marked trails followed, in order from the start; very short pieces join their neighbour."""

    def owner(way: int, previous: uuid.UUID | None) -> uuid.UUID:
        owners = [t for t in graph.way_trails.get(way, []) if t in trails_by_id]
        if previous in owners:
            return previous  # type: ignore[return-value]
        return min(owners, key=lambda t: trails_by_id[t].get("length_m") or math.inf)

    out: list[Document] = []
    current: uuid.UUID | None = None
    for a, b, way in zip(cand.nodes, cand.nodes[1:], cand.ways, strict=False):
        if way is None:
            continue
        trail_id = owner(way, current)
        d = _distance_m(a, b)
        if out and out[-1]["trail_id"] == trail_id:
            out[-1]["length_m"] += d
        else:
            out.append({"trail_id": trail_id, "length_m": d})
        current = trail_id
    merged: list[Document] = []
    for leg in out:
        if merged and (leg["length_m"] < MIN_LEG_M or merged[-1]["trail_id"] == leg["trail_id"]):
            merged[-1]["length_m"] += leg["length_m"]
        elif merged and merged[-1]["length_m"] < MIN_LEG_M:
            # A short first piece (the few metres from the hut door) joins the trail after it.
            leg["length_m"] += merged.pop()["length_m"]
            merged.append(leg)
        else:
            merged.append(leg)
    result = []
    for leg in merged:
        t = trails_by_id[leg["trail_id"]]
        result.append(
            {
                "trail_id": leg["trail_id"],
                "name": t.get("name"),
                "slug": t.get("slug"),
                "marking": t.get("marking"),
                "length_m": round(leg["length_m"]),
            }
        )
    return result


def max_sac(graph: Graph, cand: Candidate) -> str | None:
    values = [graph.way_sac.get(w) for w in cand.ways if w is not None]
    ranked = [SAC_ORDER.index(v) for v in values if v in SAC_ORDER]
    return SAC_LABEL[SAC_ORDER[max(ranked)]] if ranked else None


def route_document(
    graph: Graph, peak: Document, cand: Candidate, trails_by_id: dict[uuid.UUID, Document], sample: Sampler
) -> Document:
    coords = [[n[0], n[1]] for n in cand.nodes]  # start → peak
    profile = compute_profile([coords], sample)
    ascent, descent = profile.ascent_m, profile.descent_m
    length = profile.length_m or cand.length_m
    duration = din33466_duration_s(length, ascent, descent) if ascent is not None and descent is not None else None
    down = din33466_duration_s(length, descent, ascent) if ascent is not None and descent is not None else None
    geometry_hash = hashlib.sha256(repr(coords).encode()).hexdigest()
    return {
        "peak_id": peak["_id"],
        "peak_name": peak.get("name"),
        "peak_ele_m": peak.get("ele_m"),
        "start": {
            "kind": cand.start.kind,
            "key": cand.start.key,
            "poi_id": cand.start.poi_id,
            "name": cand.start.name,
            "point": {"type": "Point", "coordinates": list(cand.nodes[0])},
        },
        "geom": {"type": "LineString", "coordinates": coords},
        "length_m": round(length),
        "ascent_m": None if ascent is None else round(ascent),
        "descent_m": None if descent is None else round(descent),
        "duration_s": duration,
        "duration_down_s": down,
        "max_sac": max_sac(graph, cand),
        "legs": legs(graph, cand, trails_by_id),
        "profile": {
            "distances_m": profile.distances_m[::PROFILE_STEP],
            "elevations_m": profile.elevations_m[::PROFILE_STEP],
        }
        if profile.complete
        else None,
        "geometry_hash": geometry_hash,
    }


@dataclass(slots=True)
class PeakResult:
    peak: str | None
    written: int = 0
    unchanged: int = 0
    reason: str | None = None


#: A trail end counts as a start only well below the peak: the end of a ridge trail at a saddle
#: next to the summit is not where an ascent begins.
MIN_TRAILHEAD_DROP_M = 500


def _worth_starting(start: Start, peak: Document, sample: Sampler) -> bool:
    if start.kind == "hut":
        return True
    peak_ele = peak.get("ele_m")
    ele = sample([start.point])[0]
    if peak_ele is None or ele is None:
        return False
    return ele <= float(peak_ele) - MIN_TRAILHEAD_DROP_M


def generate_for_peak(db: Database[Document], peak: Document, sample: Sampler) -> PeakResult:
    result = PeakResult(peak.get("name"))
    point = _node(peak["geom"]["coordinates"])
    graph, trails = load_graph(db, point)
    peak_node = graph.nearest(point)
    if peak_node is None:
        result.reason = "no_marked_trail_on_peak"
        return result
    trails_by_id = {t["_id"]: t for t in trails}
    now = datetime.now(UTC)
    starts = [s for s in find_starts(db, peak, trails) if _worth_starting(s, peak, sample)]
    for cand in candidates(graph, peak_node, starts):
        doc = route_document(graph, peak, cand, trails_by_id, sample)
        existing = db[SUMMIT_ROUTES].find_one({"peak_id": peak["_id"], "start.key": doc["start"]["key"]})
        if existing and existing.get("geometry_hash") == doc["geometry_hash"]:
            result.unchanged += 1
            continue
        if existing and existing.get("status") == "approved":
            # The ways changed under an approved ascent: its trail is hidden until it is reviewed again.
            db[m.TRAILS].update_many(
                {"summit_route_id": existing["_id"], "status": "active"},
                {"$set": m.touch({"status": "hidden"})},
            )
        doc.update({"status": "proposed", "review_note": None, "reviewed_by": None, "reviewed_at": None})
        doc.update({"generated_at": now, "updated_at": now})
        db[SUMMIT_ROUTES].update_one(
            {"peak_id": peak["_id"], "start.key": doc["start"]["key"]},
            {"$set": doc, "$setOnInsert": {"_id": uuid.uuid4(), "created_at": now}},
            upsert=True,
        )
        result.written += 1
    return result


def popular_peaks(db: Database[Document], limit: int, min_ele: int = 1700) -> list[Document]:
    """Named peaks that marked trails pass by, the most connected first, then the highest."""
    rows = db[m.TRAIL_POIS].aggregate(
        [
            {"$match": {"distance_from_trail_m": {"$lte": 100}}},
            {"$group": {"_id": "$poi_id", "trails": {"$addToSet": "$trail_id"}}},
            {"$lookup": {"from": m.POIS, "localField": "_id", "foreignField": "_id", "as": "poi"}},
            {"$unwind": "$poi"},
            {"$match": {"poi.category": "peak", "poi.status": "active", "poi.name": {"$ne": None}, "poi.ele_m": {"$gte": min_ele}}},
            {"$project": {"poi": 1, "n": {"$size": "$trails"}}},
            {"$sort": {"n": -1, "poi.ele_m": -1}},
            {"$limit": limit},
        ]
    )
    return [row["poi"] for row in rows]
