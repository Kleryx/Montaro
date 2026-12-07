"""Elevation profile helpers."""

import random

import pytest
from montaro_geo.elevation import (
    Section,
    ascent_descent,
    geodesic_distance_m,
    min_max,
    resample_line,
    smooth,
    steepest_sections,
)


def test_geodesic_distance_one_degree_of_latitude() -> None:
    # One degree of latitude near 45°N is about 111.1 km on WGS84.
    assert geodesic_distance_m((25.0, 45.0), (25.0, 46.0)) == pytest.approx(111_141, abs=10)
    assert geodesic_distance_m((25.0, 45.0), (25.0, 45.0)) == 0


def test_resample_line_every_20_m() -> None:
    line = [(25.0, 45.0), (25.0, 45.001), (25.0, 45.002)]  # about 222 m, two segments
    distances, points = resample_line(line, interval_m=20)
    assert distances[0] == 0 and points[0] == line[0]
    assert points[-1] == line[-1]
    assert distances[-1] == pytest.approx(222.3, abs=0.5)
    steps = [b - a for a, b in zip(distances, distances[1:-1], strict=False)]
    assert all(step == pytest.approx(20) for step in steps)
    assert len(distances) == 13


def test_resample_edge_cases() -> None:
    assert resample_line([]) == ([], [])
    assert resample_line([(25.0, 45.0)]) == ([0.0], [(25.0, 45.0)])


def test_smooth_handles_missing_values() -> None:
    assert smooth([10, 12, 14, 16, 18], window=3) == [11, 12, 14, 16, 17]
    smoothed = smooth([10, None, None, None, 18], window=3)
    assert smoothed[2] is None
    assert smoothed[0] == 10
    assert smooth([None, None, None]) == [None, None, None]


def test_flat_noisy_profile_has_no_ascent() -> None:
    rng = random.Random(7)  # noqa: S311 - reproducible test noise
    noisy = [1000 + rng.uniform(-1, 1) for _ in range(500)]
    ascent, descent = ascent_descent(noisy)
    assert (ascent, descent) == (0, 0)


def test_linear_ramp_ascent() -> None:
    ramp = [i * 0.5 for i in range(201)]  # 0 → 100 m
    ascent, descent = ascent_descent(ramp)
    assert ascent == pytest.approx(100, abs=1)
    assert descent == 0


def test_ascent_and_descent_with_gaps() -> None:
    profile = [100, None, 110, 120, None, 105, 100]
    assert ascent_descent(profile) == (20, 20)
    assert ascent_descent([None, None]) == (None, None)


def test_min_max() -> None:
    assert min_max([None, 860, 2505, None, 1200]) == (860, 2505)
    assert min_max([None]) == (None, None)


def test_steepest_sections_on_synthetic_profile() -> None:
    # 20 m steps over 2 km: flat, then +20% (400–600 m), flat, −30% (1000–1200 m), flat,
    # +10% (1600–1800 m), flat.
    distances = [i * 20.0 for i in range(101)]
    values: list[float | None] = []
    elevation = 1000.0
    for d in distances:
        values.append(elevation)
        if 400 <= d < 600:
            elevation += 0.2 * 20
        elif 1000 <= d < 1200:
            elevation -= 0.3 * 20
        elif 1600 <= d < 1800:
            elevation += 0.1 * 20
    sections = steepest_sections(distances, values, window_m=200, top=3)
    assert sections == [
        Section(1000.0, 1200.0, -30.0),
        Section(400.0, 600.0, 20.0),
        Section(1600.0, 1800.0, 10.0),
    ]


def test_steepest_sections_skip_missing_values() -> None:
    distances = [0.0, 100.0, 200.0, 300.0]
    assert steepest_sections(distances, [None, None, None, None]) == []
    assert steepest_sections(distances, [0, None, 20, 20], window_m=200) == [Section(0, 200, 10.0)]
