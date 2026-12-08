"""Which named peaks can be seen from a peak or a viewpoint, from the terrain model alone.

For each candidate peak the line of sight is sampled every 30 m on the DEM. Heights are lowered
by the curvature of the Earth, reduced by atmospheric refraction (k = 0.13), and turned into
elevation angles seen from the observer's eye (1.7 m above the DEM). A peak is visible when no
intermediate sample rises to a larger angle than the peak itself. A line of sight that crosses
missing DEM data is not judged: the peak is left out rather than guessed.

The result is model based: weather, vegetation and buildings are not taken into account.
"""

import asyncio
import math
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np
from numpy.typing import NDArray
from redis.asyncio import Redis
from redis.exceptions import RedisError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.pois.service import bearing_deg
from montaro_api.modules.viewshed.schemas import Observer, VisiblePeak, VisiblePeaks

if TYPE_CHECKING:
    from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]

OBSERVER_CATEGORIES = ("peak", "viewpoint")
MAX_CANDIDATES = 200
MAX_DISTANCE_M = 60_000
SAMPLE_STEP_M = 30.0
EYE_HEIGHT_M = 1.7
REFRACTION_K = 0.13
EARTH_RADIUS_M = 6_371_008.8
CACHE_TTL_S = 30 * 24 * 60 * 60
COMPUTE_TIMEOUT_S = 5.0
MIN_DISTANCE_M = 1.0


@dataclass(frozen=True)
class Candidate:
    poi_id: str
    name: str
    ele_m: float
    lon: float
    lat: float


@dataclass(frozen=True)
class Sight:
    candidate: Candidate
    distance_m: float
    bearing_deg: int
    elevation_angle_deg: float


def cache_key(poi_id: object) -> str:
    return f"visible_peaks:{poi_id}"


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance in metres between two (lon, lat) points."""
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * (
        math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def curvature_drop_m(distance_m: float | NDArray[np.float64]) -> float | NDArray[np.float64]:
    """How much lower a point appears because of the Earth's curvature, net of refraction."""
    return distance_m**2 * (1 - REFRACTION_K) / (2 * EARTH_RADIUS_M)


def elevation_angle_rad(
    height_m: float | NDArray[np.float64],
    distance_m: float | NDArray[np.float64],
    eye_m: float,
) -> float | NDArray[np.float64]:
    """Angle above the horizontal from the eye to a point at `height_m`, `distance_m` away."""
    return np.arctan2(height_m - curvature_drop_m(distance_m) - eye_m, distance_m)


def intermediate_points(
    start: tuple[float, float], end: tuple[float, float], fractions: NDArray[np.float64]
) -> NDArray[np.float64]:
    """(lon, lat) points at the given fractions of the great circle from `start` to `end`."""
    lon1, lat1, lon2, lat2 = map(math.radians, (start[0], start[1], end[0], end[1]))
    a = np.array([math.cos(lat1) * math.cos(lon1), math.cos(lat1) * math.sin(lon1), math.sin(lat1)])
    b = np.array([math.cos(lat2) * math.cos(lon2), math.cos(lat2) * math.sin(lon2), math.sin(lat2)])
    omega = math.acos(max(-1.0, min(1.0, float(a @ b))))
    if omega == 0:
        points = np.repeat(a[None, :], len(fractions), axis=0)
    else:
        wa = np.sin((1 - fractions) * omega) / math.sin(omega)
        wb = np.sin(fractions * omega) / math.sin(omega)
        points = wa[:, None] * a + wb[:, None] * b
    lat = np.degrees(np.arctan2(points[:, 2], np.hypot(points[:, 0], points[:, 1])))
    lon = np.degrees(np.arctan2(points[:, 1], points[:, 0]))
    result: NDArray[np.float64] = np.column_stack([lon, lat])
    return result


def line_of_sight(
    sampler: "DemSampler", observer: tuple[float, float], candidates: list[Candidate]
) -> tuple[float, list[Sight]]:
    """The observer's eye height and the visible candidates. No DEM at the observer → error."""
    ground = sampler.sample(observer[0], observer[1])
    if ground is None:
        raise AppError(
            "provider_unavailable", 503, "The terrain model has no elevation at this place."
        )
    eye = float(ground) + EYE_HEIGHT_M
    lines: list[tuple[Candidate, float, NDArray[np.float64]]] = []
    for candidate in candidates:
        distance = haversine_m(observer, (candidate.lon, candidate.lat))
        if distance < MIN_DISTANCE_M or distance > MAX_DISTANCE_M:
            continue
        along = np.arange(SAMPLE_STEP_M, distance, SAMPLE_STEP_M, dtype=np.float64)
        lines.append((candidate, distance, along))

    total = sum(len(along) for _, _, along in lines)
    coords = np.empty((total, 2), dtype=np.float64)
    offset = 0
    for candidate, distance, along in lines:
        end = offset + len(along)
        coords[offset:end] = intermediate_points(
            observer, (candidate.lon, candidate.lat), along / distance
        )
        offset = end
    heights = sampler.sample_many(coords) if total else np.empty(0)

    sights: list[Sight] = []
    offset = 0
    for candidate, distance, along in lines:
        end = offset + len(along)
        line_heights = heights[offset:end]
        offset = end
        if np.isnan(line_heights).any():
            continue  # the terrain is unknown somewhere on the line: do not guess
        target = float(elevation_angle_rad(candidate.ele_m, distance, eye))
        if len(along) and float(np.max(elevation_angle_rad(line_heights, along, eye))) > target:
            continue
        sights.append(
            Sight(
                candidate=candidate,
                distance_m=distance,
                bearing_deg=bearing_deg(observer[0], observer[1], candidate.lon, candidate.lat),
                elevation_angle_deg=math.degrees(target),
            )
        )
    return eye, sights


def _compute(
    dem_path: str, observer: tuple[float, float], candidates: list[Candidate]
) -> tuple[float, list[Sight]]:
    # Imported here: rasterio (GDAL) is loaded only when a computation runs, not at API start-up.
    from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]  # noqa: PLC0415

    try:
        with DemSampler(Path(dem_path)) as sampler:
            return line_of_sight(sampler, observer, candidates)
    except OSError as exc:  # rasterio's I/O errors are OSErrors
        raise AppError("provider_unavailable", 503, "The terrain model cannot be read.") from exc


def _named(value: object) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


async def candidate_peaks(db: Database, poi: Document) -> list[Candidate]:
    """The 200 nearest named peaks with a known elevation, at most 60 km away."""
    lon, lat = poi["geom"]["coordinates"][:2]
    pipeline: list[Document] = [
        {
            "$geoNear": {
                "near": {"type": "Point", "coordinates": [lon, lat]},
                "distanceField": "distance_m",
                "maxDistance": MAX_DISTANCE_M,
                "spherical": True,
                "query": {
                    "_id": {"$ne": poi["_id"]},
                    "status": "active",
                    "category": "peak",
                    "ele_m": {"$type": "number"},
                    "name": {"$type": "string"},
                },
            }
        },
        {"$sort": {"distance_m": 1, "_id": 1}},
        {"$limit": MAX_CANDIDATES},
    ]
    docs = await (await db[m.POIS].aggregate(pipeline)).to_list(MAX_CANDIDATES)
    result = []
    for doc in docs:
        name = _named(doc.get("name"))
        if name is None:
            continue
        peak_lon, peak_lat = doc["geom"]["coordinates"][:2]
        result.append(
            Candidate(
                poi_id=str(doc["_id"]),
                name=name,
                ele_m=float(doc["ele_m"]),
                lon=float(peak_lon),
                lat=float(peak_lat),
            )
        )
    return result


async def compute_visible_peaks(db: Database, poi: Document, dem_path: str) -> VisiblePeaks:
    """The visible peaks, sorted by bearing; `503 computation_timeout` after 5 seconds."""
    lon, lat = (float(v) for v in poi["geom"]["coordinates"][:2])
    candidates = await candidate_peaks(db, poi)
    try:
        eye, sights = await asyncio.wait_for(
            asyncio.to_thread(_compute, dem_path, (lon, lat), candidates), COMPUTE_TIMEOUT_S
        )
    except TimeoutError as exc:
        raise AppError(
            "computation_timeout", 503, "The visible peaks could not be computed in time."
        ) from exc
    items = [
        VisiblePeak(
            poi_id=s.candidate.poi_id,
            name=s.candidate.name,
            ele_m=round(s.candidate.ele_m),
            distance_m=round(s.distance_m),
            bearing_deg=s.bearing_deg,
            elevation_angle_deg=round(s.elevation_angle_deg, 2),
        )
        for s in sights
    ]
    items.sort(key=lambda item: (item.bearing_deg, item.distance_m, item.poi_id))
    return VisiblePeaks(items=items, observer=Observer(lon=lon, lat=lat, ele_m=round(eye, 1)))


def check_observer(poi: Document) -> None:
    """Only peaks and viewpoints are observers: anything else is `422 unsupported_poi_category`."""
    if poi["category"] not in OBSERVER_CATEGORIES:
        raise AppError(
            "unsupported_poi_category",
            422,
            "Visible peaks are only computed for peaks and viewpoints.",
        )


async def visible_peaks(
    db: Database, redis: Redis, poi: Document, dem_path: str | None
) -> VisiblePeaks:
    """From the 30-day Redis cache when it is there. A Redis outage only costs speed.

    Without a configured DEM the answer is `503 provider_not_configured`, unless it is cached.
    """
    check_observer(poi)
    key = cache_key(poi["_id"])
    try:
        cached = await redis.get(key)
    except RedisError:
        cached = None
    if cached:
        return VisiblePeaks.model_validate_json(cached)
    if not dem_path:
        raise AppError("provider_not_configured", 503, "The terrain model is not configured.")
    result = await compute_visible_peaks(db, poi, dem_path)
    try:
        await redis.set(key, result.model_dump_json(), ex=CACHE_TTL_S)
    except RedisError:
        pass
    return result
