"""Profile de altitudine și statistici ale traseelor din relieful Copernicus (issue #194).

Altitudinile vin doar din DEM (`DemSampler`), nu din eticheta `ele` din OSM și nu din GPS.
Golurile (puncte fără altitudine) nu se completează prin interpolare: rămân `None`.
"""

import os
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import montaro_api.core.models as m
from montaro_geo.elevation import (  # type: ignore[import-untyped,unused-ignore]
    ascent_descent,
    min_max,
    resample_line,
    smooth,
)
from montaro_geo.hiking import (  # type: ignore[import-untyped,unused-ignore]
    din33466_duration_s,
    effort_level,
)
from pymongo import UpdateOne
from pymongo.database import Database

Document = dict[str, Any]
#: Calea implicită a rasterului (VRT-ul construit de `dem download`).
DEFAULT_DEM_PATH = "data/dem/copernicus-ro.vrt"
DEM_SOURCE = "copernicus-glo30"
SAMPLE_INTERVAL_M = 20
SMOOTH_WINDOW = 5
HYSTERESIS_M = 3.0
#: Peste această parte de eșantioane fără altitudine, statisticile rămân `None`.
MISSING_MAX_RATIO = 0.05
BATCH_SIZE = 200

#: Eșantionează altitudinile pentru o listă de `(lon, lat)`; `None` unde DEM-ul nu are valoare.
Sampler = Callable[[Sequence[tuple[float, float]]], list[float | None]]


def dem_path(options: dict[str, str]) -> Path:
    return Path(options.get("dem_path") or os.environ.get("MONTARO_DEM_PATH") or DEFAULT_DEM_PATH)


@dataclass(slots=True)
class Profile:
    distances_m: list[float] = field(default_factory=list)
    elevations_m: list[float | None] = field(default_factory=list)
    #: O intrare per porțiune continuă: indicii de început/sfârșit în profil și lungimea.
    parts: list[Document] = field(default_factory=list)
    ascent_m: float | None = None
    descent_m: float | None = None
    min_ele_m: float | None = None
    max_ele_m: float | None = None
    missing_ratio: float = 0.0

    @property
    def length_m(self) -> float:
        return self.distances_m[-1] if self.distances_m else 0.0

    @property
    def complete(self) -> bool:
        """Au fost destule altitudini pentru statistici."""
        return bool(self.elevations_m) and self.missing_ratio <= MISSING_MAX_RATIO


def compute_profile(parts: Sequence[Sequence[Sequence[float]]], sample: Sampler) -> Profile:
    """Profilul unui traseu din porțiunile lui continue.

    Fiecare porțiune se reeșantionează la 20 m, se eșantionează în DEM și se netezește separat.
    Porțiunile se concatenează; golul dintre ele nu adaugă distanță. Urcarea și coborârea se
    adună pe porțiuni, ca să nu conteze saltul peste un gol.
    """
    profile = Profile()
    offset = 0.0
    total_ascent = total_descent = 0.0
    any_stats = False
    raw_missing = raw_total = 0
    for part in parts:
        coords = [(float(c[0]), float(c[1])) for c in part]
        distances, points = resample_line(coords, SAMPLE_INTERVAL_M)
        if not points:
            continue
        raw = sample(points)
        raw_total += len(raw)
        raw_missing += sum(1 for v in raw if v is None)
        smoothed = smooth(raw, SMOOTH_WINDOW)
        start = len(profile.distances_m)
        profile.distances_m.extend(round(offset + d, 1) for d in distances)
        profile.elevations_m.extend(None if v is None else round(v, 1) for v in smoothed)
        profile.parts.append(
            {
                "start_index": start,
                "end_index": len(profile.distances_m) - 1,
                "length_m": round(distances[-1]),
            }
        )
        offset += distances[-1]
        ascent, descent = ascent_descent(smoothed, HYSTERESIS_M)
        if ascent is not None and descent is not None:
            any_stats = True
            total_ascent += ascent
            total_descent += descent
    if not profile.elevations_m:
        return profile
    # Raportul se măsoară pe eșantioanele DEM, înainte de netezire (care ar masca golurile).
    profile.missing_ratio = raw_missing / raw_total if raw_total else 0.0
    if profile.complete and any_stats:
        profile.ascent_m = total_ascent
        profile.descent_m = total_descent
        profile.min_ele_m, profile.max_ele_m = min_max(profile.elevations_m)
    return profile


def trail_stats(profile: Profile) -> Document:
    """Câmpurile din `trails`; toate `None` când profilul nu are statistici."""
    if profile.ascent_m is None or profile.descent_m is None:
        return {
            "ascent_m": None,
            "descent_m": None,
            "min_ele_m": None,
            "max_ele_m": None,
            "duration_s": None,
            "duration_reverse_s": None,
            "effort": None,
        }
    length = profile.length_m
    duration = din33466_duration_s(length, profile.ascent_m, profile.descent_m)
    # În sens invers urcarea devine coborâre și invers.
    reverse = din33466_duration_s(length, profile.descent_m, profile.ascent_m)
    return {
        "ascent_m": round(profile.ascent_m),
        "descent_m": round(profile.descent_m),
        "min_ele_m": round(profile.min_ele_m) if profile.min_ele_m is not None else None,
        "max_ele_m": round(profile.max_ele_m) if profile.max_ele_m is not None else None,
        "duration_s": duration,
        "duration_reverse_s": reverse,
        "effort": effort_level(duration, profile.ascent_m),
    }


def profile_document(trail_id: uuid.UUID, profile: Profile) -> Document:
    return {
        "_id": trail_id,
        "sample_interval_m": SAMPLE_INTERVAL_M,
        "distances_m": profile.distances_m,
        "elevations_m": profile.elevations_m,
        "parts": profile.parts,
        "dem_source": DEM_SOURCE,
        "computed_at": m.now(),
    }


@dataclass(slots=True)
class ProfileBatch:
    """Scrierile unui lot (aplicate într-o singură operațiune) și problemele găsite."""

    trail_ops: list[Any] = field(default_factory=list)
    profile_ops: list[Any] = field(default_factory=list)
    #: `(trail_id, osm_id, missing_ratio)` pentru traseele cu prea puține altitudini.
    missing: list[tuple[uuid.UUID, int | None, float]] = field(default_factory=list)
    computed: int = 0


def plan_batch(db: Database[Document], trail_ids: Sequence[uuid.UUID], sample: Sampler) -> ProfileBatch:
    batch = ProfileBatch()
    docs = db[m.TRAILS].find({"_id": {"$in": list(trail_ids)}}, {"geom": 1, "osm_id": 1})
    for doc in docs:
        geom = doc.get("geom")
        if not geom or not geom.get("coordinates"):
            continue
        profile = compute_profile(geom["coordinates"], sample)
        if not profile.elevations_m:
            continue
        batch.computed += 1
        if not profile.complete:
            batch.missing.append((doc["_id"], doc.get("osm_id"), profile.missing_ratio))
        batch.trail_ops.append(
            UpdateOne({"_id": doc["_id"]}, {"$set": m.touch(trail_stats(profile))})
        )
        batch.profile_ops.append(
            UpdateOne(
                {"_id": doc["_id"]},
                {"$set": {k: v for k, v in profile_document(doc["_id"], profile).items() if k != "_id"}},
                upsert=True,
            )
        )
    return batch
