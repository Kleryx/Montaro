"""Trail-running time estimate. Missing inputs give None, never a guess."""

FLAT_MIN_PER_KM = 6.0
ASCENT_MIN_PER_10M = 1.0
DESCENT_MIN_PER_10M = 0.2


def running_duration_s(
    length_m: float | None, ascent_m: float | None, descent_m: float | None
) -> int | None:
    """Estimated running time in seconds: 6 min/km on the flat, plus 1 min per 10 m of ascent
    and 0.2 min per 10 m of descent. Indicative only."""
    if length_m is None or ascent_m is None or descent_m is None:
        return None
    minutes = (
        (length_m / 1000) * FLAT_MIN_PER_KM
        + (ascent_m / 10) * ASCENT_MIN_PER_10M
        + (descent_m / 10) * DESCENT_MIN_PER_10M
    )
    return round(minutes * 60)
