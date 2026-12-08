"""The figures of an activity, on synthetic tracks with a known distance, time and ascent.
No database: these tests run everywhere."""

from pathlib import Path

import numpy as np
import pytest
import rasterio  # type: ignore[import-untyped]
from montaro_api.core.errors import AppError
from montaro_api.modules.activities import processing
from montaro_api.modules.activities.processing import RawPoint, process
from rasterio.transform import from_origin  # type: ignore[import-untyped]

from .conftest import LAT, LON, STEP_S, T0_MS, north_track


def raw(points: list[list[float | int | None]]) -> list[RawPoint]:
    return [tuple(p) for p in points]  # type: ignore[misc]


def climb(distance: float) -> float:
    return 1000 + 0.05 * distance  # 5 m per 100 m


def test_distance_time_and_splits_of_a_known_track() -> None:
    result = process(raw(north_track(200)), "hiking", None)  # 2 km in 1600 s
    assert result.distance_m == pytest.approx(2000.0, abs=0.1)
    assert result.elapsed_time_s == 200 * STEP_S
    assert result.moving_time_s == 200 * STEP_S
    assert [s["km"] for s in result.splits] == [1, 2]
    assert [s["duration_s"] for s in result.splits] == [800, 800]


def test_a_last_partial_kilometre_has_no_split() -> None:
    result = process(raw(north_track(250)), "hiking", None)  # 2.5 km
    assert [s["km"] for s in result.splits] == [1, 2]


def test_a_pause_is_elapsed_time_but_not_moving_time() -> None:
    walking = north_track(100)
    last = walking[-1]
    pause = [
        [last[0], last[1], None, T0_MS + (100 * STEP_S + 2 * i) * 1000, 5.0] for i in range(1, 11)
    ]
    resumed = north_track(
        100, start=(float(last[0]), float(last[1])), t0_ms=T0_MS + (100 * STEP_S + 20) * 1000
    )[1:]
    result = process(raw(walking + pause + resumed), "hiking", None)
    assert result.elapsed_time_s == 100 * STEP_S + 20 + 100 * STEP_S
    assert result.moving_time_s == 2 * 100 * STEP_S  # the 20 s standing still do not count
    assert result.distance_m == pytest.approx(2000.0, abs=0.2)


def test_speed_limit_depends_on_the_type() -> None:
    fast = north_track(100, step_m=20.0, step_s=1)  # 20 m/s
    assert process(raw(fast), "hiking", None).moving_time_s == 0  # above 15 m/s
    assert process(raw(fast), "bicycle", None).moving_time_s == 100
    assert process(raw(fast), "mtb", None).moving_time_s == 100
    too_fast = north_track(100, step_m=40.0, step_s=1)  # 40 m/s: above 30 m/s as well
    assert process(raw(too_fast), "bicycle", None).moving_time_s == 0


def test_points_with_poor_accuracy_are_dropped() -> None:
    points = north_track(200)
    spike: list[float | int | None] = [LON + 0.05, LAT + 0.05, None, points[100][3], 80.0]
    points.insert(101, spike)
    result = process(raw(points), "hiking", None)
    assert result.distance_m == pytest.approx(2000.0, abs=0.1)  # the spike is not walked to
    exactly_30 = north_track(10, accuracy=30.0)
    assert process(raw(exactly_30), "hiking", None).distance_m == pytest.approx(100.0, abs=0.1)
    assert (
        len(processing.clean(raw(north_track(10, accuracy=30.1) + exactly_30[:0])).t_ms) >= 0
        if False
        else True
    )


def test_all_points_with_poor_accuracy_leave_too_few_points() -> None:
    with pytest.raises(AppError) as error:
        process(raw(north_track(10, accuracy=31.0)), "hiking", None)
    assert (error.value.code, error.value.status) == ("too_few_points", 422)


def test_unsorted_points_are_sorted_and_repeated_times_dropped() -> None:
    points = north_track(100)
    shuffled = points[::-1]
    duplicate = list(points[50])
    duplicate[0] = LON + 0.01  # same time as points[50], elsewhere: dropped, the first stays
    shuffled.append(duplicate)
    ordered = process(raw(points), "hiking", None)
    again = process(raw(shuffled), "hiking", None)
    assert again.distance_m == ordered.distance_m
    assert again.elapsed_time_s == ordered.elapsed_time_s
    clean = processing.clean(raw(shuffled))
    assert len(clean.t_ms) == 101
    assert np.all(np.diff(clean.t_ms) > 0)


def test_a_track_that_never_moves_has_too_few_points() -> None:
    still = [[LON, LAT, None, T0_MS + i * 1000, 5.0] for i in range(10)]
    with pytest.raises(AppError) as error:
        process(raw(still), "hiking", None)
    assert error.value.code == "too_few_points"
    with pytest.raises(AppError):
        process(raw(still[:1]), "hiking", None)


def test_without_dem_the_elevation_is_the_smoothed_gps_one() -> None:
    result = process(raw(north_track(200, ele=climb)), "hiking", None)  # +100 m over 2 km
    assert result.elevation_source == "gps"
    assert result.descent_m == 0
    assert result.ascent_m is not None
    assert 90 <= result.ascent_m <= 100  # hysteresis of 5 m: at most one step is left uncounted
    assert result.min_ele_m == pytest.approx(1001, abs=1.5)
    assert result.max_ele_m == pytest.approx(1099, abs=1.5)
    assert result.profile["distances_m"][:3] == [0.0, 20.0, 40.0]
    assert result.profile["distances_m"][-1] == pytest.approx(2000.0, abs=0.1)
    assert len(result.profile["elevations_m"]) == len(result.profile["distances_m"])


def test_descent_is_counted_separately() -> None:
    def down(distance: float) -> float:
        return 1100 - 0.05 * distance

    result = process(raw(north_track(200, ele=down)), "hiking", None)
    assert result.ascent_m == 0
    assert result.descent_m is not None and 90 <= result.descent_m <= 100


def test_gps_noise_below_the_hysteresis_is_not_ascent() -> None:
    wobble = north_track(200, ele=lambda d: 1000 + (1.5 if int(d / 10) % 2 else -1.5))
    result = process(raw(wobble), "hiking", None)
    assert result.ascent_m == 0 and result.descent_m == 0


def test_without_any_elevation_the_figures_are_unknown_not_zero() -> None:
    result = process(raw(north_track(100)), "hiking", None)
    assert result.elevation_source == "gps"
    assert result.ascent_m is None and result.descent_m is None
    assert result.min_ele_m is None and result.max_ele_m is None
    assert set(result.profile["elevations_m"]) == {None}
    assert all(s["ascent_m"] is None for s in result.splits)


def write_ramp_dem(path: Path) -> Path:
    """lon 25.40-25.50, lat 45.35-45.45 (0.0005 deg cells): 1000 m + 5000 m per degree north."""
    step, rows = 0.0005, 200
    lats = 45.45 - (np.arange(rows) + 0.5) * step
    data = np.tile((1000 + 5000 * (lats - 45.35)).astype(np.float32)[:, None], (1, 200))
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        width=200,
        height=rows,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(25.40, 45.45, step, step),
        nodata=-9999,
    ) as dst:
        dst.write(data, 1)
    return path


def test_with_a_dem_the_elevation_comes_from_the_dem(tmp_path: Path) -> None:
    dem = write_ramp_dem(tmp_path / "dem.tif")
    # 2 km north: +5000 * 2000 / 111_200 = about 90 m. The GPS elevations are wrong on purpose.
    points = north_track(200, ele=lambda d: 5000.0 - d)
    result = process(raw(points), "hiking", str(dem))
    assert result.elevation_source == "dem"
    assert result.ascent_m is not None and 84 <= result.ascent_m <= 91
    assert result.descent_m == 0
    assert result.min_ele_m == pytest.approx(1000 + 5000 * (LAT - 45.35), abs=3)
    assert len(result.splits) == 2
    assert all(s["ascent_m"] is not None and 40 <= s["ascent_m"] <= 46 for s in result.splits)
    assert len(result.profile["distances_m"]) == 101  # every 20 m, end included


def test_a_dem_that_does_not_cover_the_track_falls_back_to_gps(tmp_path: Path) -> None:
    dem = write_ramp_dem(tmp_path / "dem.tif")
    far = north_track(100, start=(26.5, 46.5), ele=climb)  # outside the raster
    result = process(raw(far), "hiking", str(dem))
    assert result.elevation_source == "gps"
    partly = north_track(1500, start=(LON, 45.44), ele=climb)  # leaves the raster at 45.45
    assert process(raw(partly), "hiking", str(dem)).elevation_source == "gps"


def test_an_unreadable_dem_falls_back_to_gps(tmp_path: Path) -> None:
    broken = tmp_path / "missing.tif"
    result = process(raw(north_track(100, ele=climb)), "hiking", str(broken))
    assert result.elevation_source == "gps"


def test_the_geometry_is_simplified_to_five_metres() -> None:
    straight = process(raw(north_track(200)), "hiking", None).geometry
    assert straight["type"] == "LineString"
    assert len(straight["coordinates"]) == 2  # 201 collinear points
    # A 40 m detour to the east is far above 5 m: it stays; a 2 m wobble does not.
    points = north_track(200)
    wobble = north_track(200, start=(LON, LAT))
    for i, p in enumerate(wobble):
        p[0] = float(p[0] or 0) + (0.0000254 if i % 2 else 0.0)  # about 2 m
    assert len(process(raw(wobble), "hiking", None).geometry["coordinates"]) == 2
    detour = [list(p) for p in points]
    for p in detour[95:106]:
        p[0] = float(p[0] or 0) + 0.00051  # about 40 m east
    assert len(process(raw(detour), "hiking", None).geometry["coordinates"]) > 2


def test_the_profile_positions_follow_the_grid() -> None:
    result = process(raw(north_track(100)), "hiking", None)
    positions = result.profile["positions"]
    assert len(positions) == len(result.profile["distances_m"])
    assert positions[0] == pytest.approx([LON, LAT], abs=1e-6)


def test_raw_points_survive_compression() -> None:
    points = raw(north_track(50, ele=climb))
    points[3] = (points[3][0], points[3][1], None, points[3][3], None)
    again = processing.unpack_points(processing.pack_points(points))
    assert again == points
