"""DIN 33466 walking time and effort level."""

import pytest
from montaro_geo.hiking import din33466_duration_s, effort_level


@pytest.mark.parametrize(
    ("length_m", "ascent_m", "descent_m", "expected"),
    [
        (12_000, 1000, 1000, 24_600),
        (5_000, 300, 300, 8_010),
        (8_000, 0, 0, 7_200),
        (0, 600, 0, 7_200),
    ],
)
def test_duration(length_m: float, ascent_m: float, descent_m: float, expected: int) -> None:
    assert din33466_duration_s(length_m, ascent_m, descent_m) == expected


@pytest.mark.parametrize("args", [(None, 100, 100), (1000, None, 100), (1000, 100, None)])
def test_duration_unknown(args: tuple[float | None, float | None, float | None]) -> None:
    assert din33466_duration_s(*args) is None


@pytest.mark.parametrize(
    ("hours", "ascent", "level"),
    [
        (3, 500, 1),
        (3, 501, 2),
        (3.01, 500, 2),
        (6, 1000, 2),
        (6, 1001, 3),
        (9, 1600, 3),
        (9.01, 1600, 4),
        (2, 1601, 4),
    ],
)
def test_effort_limits(hours: float, ascent: float, level: int) -> None:
    assert effort_level(hours * 3600, ascent) == level


def test_effort_unknown() -> None:
    assert effort_level(None, 100) is None
    assert effort_level(3600, None) is None
