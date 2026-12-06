"""Walking time (DIN 33466) and effort level. Missing inputs give None, never a guess."""

HORIZONTAL_KMH = 4.0
ASCENT_M_PER_H = 300.0
DESCENT_M_PER_H = 500.0

# (max hours, max ascent in metres) for effort levels 1, 2 and 3; anything above is 4.
EFFORT_LIMITS: tuple[tuple[float, float], ...] = ((3, 500), (6, 1000), (9, 1600))


def din33466_duration_s(
    length_m: float | None, ascent_m: float | None, descent_m: float | None
) -> int | None:
    """Estimated walking time in seconds: the larger of the horizontal and vertical times plus
    half of the smaller one."""
    if length_m is None or ascent_m is None or descent_m is None:
        return None
    horizontal_h = (length_m / 1000) / HORIZONTAL_KMH
    vertical_h = ascent_m / ASCENT_M_PER_H + descent_m / DESCENT_M_PER_H
    total_h = max(horizontal_h, vertical_h) + min(horizontal_h, vertical_h) / 2
    return round(total_h * 3600)


def effort_level(duration_s: float | None, ascent_m: float | None) -> int | None:
    """1 (easy) to 4 (very demanding), from duration and total ascent."""
    if duration_s is None or ascent_m is None:
        return None
    hours = duration_s / 3600
    for level, (max_hours, max_ascent) in enumerate(EFFORT_LIMITS, start=1):
        if hours <= max_hours and ascent_m <= max_ascent:
            return level
    return 4
