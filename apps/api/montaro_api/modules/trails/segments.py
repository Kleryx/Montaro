"""Walking time between consecutive places of a trail: start, each POI in order, end (#634).

Each stretch gets its length, ascent, descent and DIN 33466 time from the stored elevation profile
(`trail_profiles`). Ascent and descent are summed inside each continuous part of the profile, so a
jump across an OSM gap counts for neither. DIN 33466 is not additive (the sum of the stretches is
longer than the time of the whole trail), so the stretch times are scaled to add up to the trail's
own `duration_s` (and `duration_reverse_s` for the other direction). Without a profile, or with no
known elevation in a stretch, the time is `None` with a reason: never a guess.
"""

from collections.abc import Sequence

from montaro_geo.elevation import ascent_descent  # type: ignore[import-untyped,unused-ignore]
from montaro_geo.hiking import din33466_duration_s  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_profile.service import ProfileData, interpolate, load_profile_data
from montaro_api.modules.trails.schemas import TrailPoi, TrailSegment


def _stretch_values(profile: ProfileData, lo: float, hi: float) -> list[list[float | None]]:
    """The profile's elevations between `lo` and `hi` (profile distances), one list per part."""
    pieces = []
    distances = profile.distances_m
    for start, end in profile.parts:
        a, b = max(lo, distances[start]), min(hi, distances[end])
        if b <= a:
            continue
        inner = [
            profile.elevations_m[i] for i in range(start, end + 1) if a < distances[i] < b
        ]
        pieces.append([interpolate(profile, a), *inner, interpolate(profile, b)])
    return pieces


def _climb(pieces: Sequence[Sequence[float | None]], back: bool) -> tuple[float | None, float | None]:
    ascent = descent = 0.0
    known = False
    for piece in pieces:
        values = list(reversed(piece)) if back else list(piece)
        up, down = ascent_descent(values)
        if up is not None and down is not None:
            ascent += up
            descent += down
            known = True
    return (ascent, descent) if known else (None, None)


def _scale(raw: list[int | None], total: int | None) -> list[int | None]:
    """Stretch times scaled to add up to `total`; unchanged when a time or the total is unknown."""
    known = [v for v in raw if v is not None]
    if total is None or len(known) != len(raw) or sum(known) == 0:
        return raw
    factor = total / sum(known)
    scaled = [round(v * factor) for v in known]
    scaled[-1] += total - sum(scaled)  # rounding remainder, so the sum is exact
    return list(scaled)


def build_segments(
    profile: ProfileData | None,
    pois: Sequence[TrailPoi],
    length_m: int | None,
    duration_s: int | None,
    duration_reverse_s: int | None,
) -> list[TrailSegment]:
    """One stretch per pair of consecutive places (start, POIs by distance, end)."""
    if length_m is None or length_m <= 0:
        return []
    marks = [0.0, *(float(min(max(p.distance_along_m, 0), length_m)) for p in pois), float(length_m)]
    stretches = list(zip(marks, marks[1:], strict=False))
    scale = profile.distances_m[-1] / length_m if profile and profile.distances_m[-1] > 0 else None

    rows = []
    forward: list[int | None] = []
    backward: list[int | None] = []
    for start_m, end_m in stretches:
        length = end_m - start_m
        ascent = descent = None
        reason = "missing_profile"
        if profile is not None and scale is not None:
            pieces = _stretch_values(profile, start_m * scale, end_m * scale)
            ascent, descent = _climb(pieces, back=False)
            reason = "missing_elevation" if ascent is None else None
        if length <= 0:
            ascent, descent, reason = 0.0, 0.0, None
        forward.append(
            None if reason else din33466_duration_s(length, ascent, descent) if length > 0 else 0
        )
        backward.append(
            None if reason else din33466_duration_s(length, descent, ascent) if length > 0 else 0
        )
        rows.append((start_m, end_m, length, ascent, descent, reason))

    forward = _scale(forward, duration_s)
    backward = _scale(backward, duration_reverse_s)
    return [
        TrailSegment(
            from_m=round(start_m),
            to_m=round(end_m),
            length_m=round(length),
            ascent_m=None if ascent is None else round(ascent),
            descent_m=None if descent is None else round(descent),
            duration_s=fwd,
            duration_reverse_s=bwd,
            unknown_reason=reason,  # type: ignore[arg-type]
        )
        for (start_m, end_m, length, ascent, descent, reason), fwd, bwd in zip(
            rows, forward, backward, strict=True
        )
    ]


async def trail_segments(db: Database, trail: Document, pois: Sequence[TrailPoi]) -> list[TrailSegment]:
    try:
        profile: ProfileData | None = await load_profile_data(db, trail)
    except AppError as error:
        if error.code != "profile_not_ready":
            raise
        profile = None
    return build_segments(
        profile,
        sorted(pois, key=lambda p: (p.distance_along_m, p.id)),
        trail.get("length_m"),
        trail.get("duration_s"),
        trail.get("duration_reverse_s"),
    )
