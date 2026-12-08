"""GET /api/v1/pois/{id}/visible-peaks, on synthetic DEMs written to a temporary GeoTIFF."""

import math
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import rasterio  # type: ignore[import-untyped]
from factories import poi_factory
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.viewshed import service
from montaro_api.modules.viewshed.router import dem_path
from montaro_api.modules.viewshed.service import (
    Candidate,
    cache_key,
    curvature_drop_m,
    line_of_sight,
)
from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]
from numpy.typing import NDArray
from rasterio.transform import from_origin  # type: ignore[import-untyped]

# The raster: 24.9°-25.9° E, 44.95°-45.05° N, 0.001° pixels. The observer stands at 25° E, 45° N.
WEST, NORTH, STEP = 24.9, 45.05, 0.001
COLS, ROWS = 1000, 100
OBSERVER = (25.0, 45.0)
M_PER_DEG_LON = math.pi / 180 * service.EARTH_RADIUS_M * math.cos(math.radians(45.0))


def lon_at(distance_m: float) -> float:
    """Longitude of the point `distance_m` east of the observer (along the parallel)."""
    return OBSERVER[0] + distance_m / M_PER_DEG_LON


def write_dem(
    path: Path,
    ground: float,
    ridge: tuple[float, float] | None = None,
    nodata_at: float | None = None,
) -> Path:
    """A flat DEM at `ground`, optionally with a north-south ridge `(distance east, height)`."""
    data: NDArray[np.float32] = np.full((ROWS, COLS), ground, dtype=np.float32)
    lons = WEST + (np.arange(COLS) + 0.5) * STEP
    if ridge is not None:
        distance, height = ridge
        center = lon_at(distance)
        data[:, np.abs(lons - center) <= 3 * STEP] = height
    if nodata_at is not None:
        data[:, np.abs(lons - lon_at(nodata_at)) <= 3 * STEP] = -9999
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        width=COLS,
        height=ROWS,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_origin(WEST, NORTH, STEP, STEP),
        nodata=-9999,
    ) as dst:
        dst.write(data, 1)
    return path


def peak(distance_m: float, ele_m: float, name: str = "Vârf") -> Candidate:
    return Candidate(poi_id=name, name=name, ele_m=ele_m, lon=lon_at(distance_m), lat=OBSERVER[1])


def visible(dem: Path, *candidates: Candidate) -> list[str]:
    with DemSampler(dem) as sampler:
        _, sights = line_of_sight(sampler, OBSERVER, list(candidates))
    return [s.candidate.name for s in sights]


# --- line of sight ---------------------------------------------------------------------------


def test_dealul_dintre_observator_si_varf_il_ascunde(tmp_path: Path) -> None:
    hill = write_dem(tmp_path / "hill.tif", ground=1000, ridge=(5_000, 2000))
    assert visible(hill, peak(10_000, 1500)) == []


def test_fara_deal_varful_se_vede(tmp_path: Path) -> None:
    flat = write_dem(tmp_path / "flat.tif", ground=1000)
    assert visible(flat, peak(10_000, 1500)) == ["Vârf"]


def test_dealul_din_spatele_varfului_nu_il_ascunde(tmp_path: Path) -> None:
    behind = write_dem(tmp_path / "behind.tif", ground=1000, ridge=(15_000, 2000))
    assert visible(behind, peak(10_000, 1500)) == ["Vârf"]


def test_curbura_e_aplicata_la_50_km(tmp_path: Path) -> None:
    # Flat ground at 0 m, a 130 m ridge at 25 km and a 300 m peak at 50 km. Without the curvature
    # the peak would look higher than the ridge; with it (k = 0.13) the ridge hides it.
    eye = 1.7
    assert math.atan((300 - eye) / 50_000) > math.atan((130 - eye) / 25_000)
    drop = curvature_drop_m(50_000.0)
    assert drop == pytest.approx(50_000**2 * 0.87 / (2 * 6_371_008.8))
    assert drop == pytest.approx(170.7, abs=0.1)

    flat = write_dem(tmp_path / "flat0.tif", ground=0)
    with DemSampler(flat) as sampler:
        eye_m, sights = line_of_sight(sampler, OBSERVER, [peak(50_000, 300)])
    assert eye_m == pytest.approx(1.7)
    assert len(sights) == 1
    assert sights[0].distance_m == pytest.approx(50_000, rel=1e-3)
    corrected = math.degrees(
        math.atan2(300 - curvature_drop_m(sights[0].distance_m) - eye, sights[0].distance_m)
    )
    uncorrected = math.degrees(math.atan2(300 - eye, sights[0].distance_m))
    assert sights[0].elevation_angle_deg == pytest.approx(corrected, abs=1e-6)
    assert uncorrected - sights[0].elevation_angle_deg == pytest.approx(0.1956, abs=1e-3)

    ridge = write_dem(tmp_path / "ridge0.tif", ground=0, ridge=(25_000, 130))
    assert visible(ridge, peak(50_000, 300)) == []


def test_teren_lipsa_pe_linie_nu_e_ghicit(tmp_path: Path) -> None:
    gap = write_dem(tmp_path / "gap.tif", ground=1000, nodata_at=5_000)
    assert visible(gap, peak(10_000, 1500)) == []


# --- endpoint --------------------------------------------------------------------------------

URL = "/api/v1/pois/{}/visible-peaks"


def point(distance_m: float) -> dict[str, Any]:
    return {"type": "Point", "coordinates": [lon_at(distance_m), OBSERVER[1]]}


@pytest.fixture
def use_dem(app: FastAPI) -> Callable[[Path | None], None]:
    def set_path(path: Path | None) -> None:
        app.dependency_overrides[dem_path] = lambda: None if path is None else str(path)

    return set_path


@pytest.mark.usefixtures("db")
async def test_raspunsul_sortat_dupa_directie_fara_varfuri_fara_nume(
    client: AsyncClient, db: Database, tmp_path: Path, use_dem: Callable[[Path | None], None]
) -> None:
    use_dem(write_dem(tmp_path / "flat.tif", ground=1000))
    observer = await poi_factory(db, category="viewpoint", name="Belvedere", geom=point(0))
    east = await poi_factory(db, name="Vârful Est", ele_m=1500.4, geom=point(10_000))
    west = await poi_factory(db, name="Vârful Vest", ele_m=1400, geom=point(-5_000))
    await poi_factory(db, name=None, ele_m=1600, geom=point(8_000))
    await poi_factory(db, name="Fără altitudine", ele_m=None, geom=point(7_000))
    await poi_factory(db, name="Prea departe", ele_m=2500, geom=point(70_000))
    await poi_factory(db, category="saddle", name="Șaua", ele_m=1300, geom=point(3_000))

    response = await client.get(URL.format(observer["_id"]))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["notice"] == "model_based"
    assert body["observer"]["lon"] == pytest.approx(OBSERVER[0])
    assert body["observer"]["lat"] == pytest.approx(OBSERVER[1])
    assert body["observer"]["ele_m"] == pytest.approx(1001.7)
    assert [item["name"] for item in body["items"]] == ["Vârful Est", "Vârful Vest"]
    first, second = body["items"]
    assert first["poi_id"] == str(east["_id"])
    assert first["ele_m"] == 1500
    assert first["distance_m"] == pytest.approx(10_000, abs=10)
    assert first["bearing_deg"] == 90
    assert first["elevation_angle_deg"] > 0
    assert second["poi_id"] == str(west["_id"])
    assert second["bearing_deg"] == 270


@pytest.mark.usefixtures("db")
async def test_al_doilea_apel_vine_din_cache(
    client: AsyncClient,
    db: Database,
    fake_redis: Any,
    tmp_path: Path,
    use_dem: Callable[[Path | None], None],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    use_dem(write_dem(tmp_path / "flat.tif", ground=1000))
    observer = await poi_factory(db, name="Vârful Observator", ele_m=1001, geom=point(0))
    await poi_factory(db, name="Vârful Est", ele_m=1500, geom=point(10_000))
    calls: list[str] = []
    compute = service._compute

    def counted(*args: Any) -> Any:
        calls.append("x")
        return compute(*args)

    monkeypatch.setattr(service, "_compute", counted)

    first = await client.get(URL.format(observer["_id"]))
    assert first.status_code == 200, first.text
    ttl = await fake_redis.ttl(cache_key(observer["_id"]))
    assert 0 < ttl <= 30 * 24 * 60 * 60
    second = await client.get(URL.format(observer["_id"]))
    assert second.status_code == 200
    assert second.json() == first.json()
    assert calls == ["x"]


@pytest.mark.usefixtures("db")
async def test_poi_de_alt_tip_e_422(
    client: AsyncClient, db: Database, use_dem: Callable[[Path | None], None]
) -> None:
    use_dem(None)
    hut = await poi_factory(db, category="alpine_hut", name="Cabana")
    response = await client.get(URL.format(hut["_id"]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unsupported_poi_category"


@pytest.mark.usefixtures("db")
async def test_fara_dem_configurat_e_503(
    client: AsyncClient, db: Database, use_dem: Callable[[Path | None], None]
) -> None:
    use_dem(None)
    observer = await poi_factory(db, name="Vârful Observator")
    response = await client.get(URL.format(observer["_id"]))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


@pytest.mark.usefixtures("db")
async def test_calculul_prea_lung_e_503(
    client: AsyncClient,
    db: Database,
    tmp_path: Path,
    use_dem: Callable[[Path | None], None],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    use_dem(write_dem(tmp_path / "flat.tif", ground=1000))
    observer = await poi_factory(db, name="Vârful Observator", geom=point(0))

    def slow(*args: Any) -> Any:
        time.sleep(0.5)
        return 0.0, []

    monkeypatch.setattr(service, "_compute", slow)
    monkeypatch.setattr(service, "COMPUTE_TIMEOUT_S", 0.05)
    response = await client.get(URL.format(observer["_id"]))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "computation_timeout"


@pytest.mark.usefixtures("db")
async def test_poi_necunoscut_e_404(
    client: AsyncClient, use_dem: Callable[[Path | None], None]
) -> None:
    use_dem(None)
    response = await client.get(URL.format("00000000-0000-0000-0000-000000000000"))
    assert response.status_code == 404
