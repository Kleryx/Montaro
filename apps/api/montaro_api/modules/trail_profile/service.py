"""The profile of a trail from `trail_profiles` (computed by the pipeline, never from the DEM here).

`parts` are continuous stretches as inclusive index ranges into `distances_m`: OSM gaps separate
them and are never joined. The reverse profile mirrors everything: distances become `length - d`,
the order flips, the parts are mirrored and ascent and descent swap.
"""

from dataclasses import dataclass
from typing import Any

from montaro_geo.elevation import ascent_descent, steepest_sections  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_profile.schemas import Part, SteepSection, TrailProfile

DEFAULT_INTERVAL_M = 20
STEEPEST_WINDOW_M = 200
STEEPEST_TOP = 3


@dataclass
class ProfileData:
    sample_interval_m: int
    distances_m: list[float]
    elevations_m: list[float | None]
    parts: list[tuple[int, int]]


def variant_etag(trail: Document, variant: str) -> str:
    """Weak ETag from the trail's `updated_at`, one per representation (`profile-reverse`...)."""
    stamp = trail.get("updated_at")
    millis = int(stamp.timestamp() * 1000) if stamp else 0
    return f'W/"{trail["_id"].hex}-{millis}-{variant}"'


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


def not_ready() -> AppError:
    return AppError("profile_not_ready", 409, "The elevation profile has not been computed yet.")


async def load_profile_data(db: Database, trail: Document) -> ProfileData:
    """The stored profile, or `409 profile_not_ready` when there is none (or it is empty)."""
    doc = await db[m.TRAIL_PROFILES].find_one({"_id": trail["_id"]})
    distances = (doc or {}).get("distances_m")
    elevations = (doc or {}).get("elevations_m")
    if not doc or not distances or elevations is None or len(elevations) != len(distances):
        raise not_ready()
    parts = [(p["start_index"], p["end_index"]) for p in doc.get("parts") or []]
    if not parts:
        parts = [(0, len(distances) - 1)]
    return ProfileData(
        sample_interval_m=doc.get("sample_interval_m") or DEFAULT_INTERVAL_M,
        distances_m=[float(d) for d in distances],
        elevations_m=[None if e is None else float(e) for e in elevations],
        parts=parts,
    )


def reverse(data: ProfileData) -> ProfileData:
    """The same profile walked the other way."""
    total = data.distances_m[-1]
    last = len(data.distances_m) - 1
    return ProfileData(
        sample_interval_m=data.sample_interval_m,
        distances_m=[round(total - d, 3) for d in reversed(data.distances_m)],
        elevations_m=list(reversed(data.elevations_m)),
        parts=[(last - end, last - start) for start, end in reversed(data.parts)],
    )


def steepest(data: ProfileData) -> list[SteepSection]:
    """The 3 steepest 200 m windows by absolute grade; a window never crosses a gap."""
    found = []
    for start, end in data.parts:
        found += steepest_sections(
            data.distances_m[start : end + 1],
            data.elevations_m[start : end + 1],
            STEEPEST_WINDOW_M,
            STEEPEST_TOP,
        )
    best = sorted(found, key=lambda s: abs(s.grade_pct), reverse=True)[:STEEPEST_TOP]
    return [SteepSection(start_m=s.start_m, end_m=s.end_m, grade_pct=s.grade_pct) for s in best]


def _round(value: Any) -> int | None:
    return None if value is None else round(value)


def part_ascent_descent(data: ProfileData) -> tuple[float | None, float | None]:
    """Ascent and descent summed over the parts, so a jump across a gap counts for neither."""
    ascent = descent = 0.0
    known = False
    for start, end in data.parts:
        up, down = ascent_descent(data.elevations_m[start : end + 1])
        if up is not None and down is not None:
            ascent += up
            descent += down
            known = True
    return (ascent, descent) if known else (None, None)


def build_profile(data: ProfileData, trail: Document, direction: str) -> TrailProfile:
    """`ascent_m`/`descent_m` are the trail's stored values (or computed from the profile when
    absent) in the forward direction, and swap in the reverse one."""
    ascent = trail.get("ascent_m")
    descent = trail.get("descent_m")
    if ascent is None and descent is None:
        ascent, descent = part_ascent_descent(data)
    if direction == "reverse":
        ascent, descent = descent, ascent
        data = reverse(data)
    return TrailProfile(
        direction=direction,  # type: ignore[arg-type]
        sample_interval_m=data.sample_interval_m,
        distances_m=data.distances_m,
        elevations_m=data.elevations_m,
        parts=[Part(start_index=s, end_index=e) for s, e in data.parts],
        ascent_m=_round(ascent),
        descent_m=_round(descent),
        steepest=steepest(data),
    )


def interpolate(data: ProfileData, distance_m: float) -> float | None:
    """Elevation at a distance along the profile, linearly between the two samples around it;
    `None` when either of them is unknown (gaps in the data are never filled in)."""
    distances = data.distances_m
    if distance_m <= distances[0]:
        return data.elevations_m[0]
    if distance_m >= distances[-1]:
        return data.elevations_m[-1]
    low, high = 0, len(distances) - 1
    while high - low > 1:
        middle = (low + high) // 2
        if distances[middle] <= distance_m:
            low = middle
        else:
            high = middle
    a, b = data.elevations_m[low], data.elevations_m[high]
    if a is None or b is None:
        return None
    span = distances[high] - distances[low]
    return a if span == 0 else a + (b - a) * (distance_m - distances[low]) / span
