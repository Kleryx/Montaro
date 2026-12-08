"""Trail-running time estimate."""

import pytest
from montaro_geo.running import running_duration_s


@pytest.mark.parametrize(
    ("length_m", "ascent_m", "descent_m", "expected"),
    [
        (10_000, 0, 0, 3_600),
        (10_000, 500, 500, 7_200),
        (21_000, 1000, 1000, 14_760),
    ],
)
def test_formula(length_m: float, ascent_m: float, descent_m: float, expected: int) -> None:
    assert running_duration_s(length_m, ascent_m, descent_m) == expected


@pytest.mark.parametrize("missing", [(None, 1, 1), (1000, None, 1), (1000, 1, None)])
def test_missing_value_gives_none(missing: tuple[float | None, float | None, float | None]) -> None:
    assert running_duration_s(*missing) is None
