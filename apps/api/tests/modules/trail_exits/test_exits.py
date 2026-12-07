"""Emergency exits: sampling, filtering, the 60-call limit, retry and the endpoint flow.

The pure tests use a synthetic trail (a straight line going north, 6 km) and a fake router; the
endpoint tests need MongoDB and run only where it is available (CI).
"""

import uuid
from types import SimpleNamespace
from typing import Any

import pytest
from arq import Retry
from factories import poi_factory, trail_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_exits import jobs
from montaro_api.modules.trail_exits.queue import get_enqueue
from montaro_api.modules.trail_exits.service import (
    MAX_ROUTE_CALLS,
    RoutingFailedError,
    compute_and_store,
    compute_exits,
    geometry_hash,
    sample_distances,
    trail_line,
)
from montaro_api.modules.trail_profile.service import ProfileData
from pyproj import Geod

GEOD = Geod(ellps="WGS84")
LON, LAT = 25.45, 45.40


def north(meters: float, east: float = 0.0) -> tuple[float, float]:
    lon, lat, _ = GEOD.fwd(LON, LAT, 0, meters)
    lon, lat, _ = GEOD.fwd(lon, lat, 90, east)
    return lon, lat


def make_geom(length_m: float) -> dict[str, Any]:
    points = [north(i * 500.0) for i in range(int(length_m / 500) + 1)]
    return {"type": "MultiLineString", "coordinates": [[list(p) for p in points]]}


def make_profile(line_total: float, elevation: Any = lambda d: 1000.0) -> ProfileData:
    distances = [float(d) for d in range(0, int(line_total) + 1, 20)]
    return ProfileData(20, distances, [elevation(d) for d in distances], [(0, len(distances) - 1)])


def poi(poi_id: str, along: float, east: float, category: str = "place") -> dict[str, Any]:
    lon, lat = north(along, east)
    return {
        "_id": poi_id,
        "name": poi_id,
        "category": category,
        "geom": {"coordinates": [lon, lat]},
    }


class FakeRouting:
    """Straight-line routes walked at 1.2 s per metre; counts the calls."""

    def __init__(self, error: AppError | None = None, seconds_per_m: float = 1.2) -> None:
        self.calls = 0
        self.error = error
        self.seconds_per_m = seconds_per_m

    async def __call__(self, start: Any, end: Any) -> Any:
        self.calls += 1
        if self.error:
            raise self.error
        _, _, distance = GEOD.inv(start.lon, start.lat, end.lon, end.lat)
        return SimpleNamespace(
            stats=SimpleNamespace(
                length_m=round(distance),
                duration_s=round(distance * self.seconds_per_m),
                ascent_m=0,
            ),
            geometry=SimpleNamespace(coordinates=[[start.lon, start.lat], [end.lon, end.lat]]),
        )


def finder(pois: list[dict[str, Any]]) -> Any:
    async def find(lon: float, lat: float) -> list[dict[str, Any]]:
        def straight(p: dict[str, Any]) -> float:
            c = p["geom"]["coordinates"]
            return float(GEOD.inv(lon, lat, c[0], c[1])[2])

        near = sorted((p for p in pois if straight(p) < 8000), key=straight)
        return near[:3]

    return find


LINE = trail_line(make_geom(6000))
PROFILE = make_profile(LINE.total)


async def test_iesirea_spre_sat_apare_la_esantionul_corect() -> None:
    village = poi("sat", along=3000, east=300)
    items = await compute_exits(LINE, PROFILE, finder([village]), FakeRouting())
    # At 1 km the way down (~2.4 ks) is longer than going back (900 s); 2 km is the first sample
    # where it is shorter than both; the village is kept once, there.
    assert [(i["at_distance_m"], i["to"]["name"]) for i in items] == [(2000, "sat")]
    assert items[0]["to"]["category"] == "place"
    assert items[0]["geometry"]["type"] == "LineString"


async def test_categoria_parcare_devine_drum() -> None:
    items = await compute_exits(
        LINE, PROFILE, finder([poi("parcare", 3000, 100, "parking")]), FakeRouting()
    )
    assert items[0]["to"]["category"] == "road"


async def test_iesirile_mai_lungi_decat_intoarcerea_sunt_eliminate() -> None:
    far = poi("departe", along=100, east=5000)  # 5 km east of the start
    items = await compute_exits(LINE, PROFILE, finder([far]), FakeRouting())
    assert items == []


async def test_iesirile_mai_lungi_decat_continuarea_sunt_eliminate() -> None:
    # Near the end the way down is longer than the 500 m that are left.
    far = poi("departe", along=5900, east=4000)
    items = await compute_exits(LINE, PROFILE, finder([far]), FakeRouting())
    assert items == []


async def test_punctul_cel_mai_inalt_este_esantion() -> None:
    profile = make_profile(LINE.total, lambda d: 1000.0 + 300.0 - abs(d - 2500) * 0.1)
    marks = sample_distances(LINE, profile)
    assert any(abs(mark - 2500) < 30 for mark in marks)
    assert marks == sorted(marks)
    assert all(0 < mark < LINE.total for mark in marks)


async def test_maximum_60_de_apeluri_de_rutare() -> None:
    long_line = trail_line(make_geom(40_000))
    profile = make_profile(long_line.total)
    # Many destinations, all too far to be exits: every candidate costs a call.
    pois = [poi(f"p{i}", along=i * 400.0, east=6000) for i in range(100)]
    routing = FakeRouting(seconds_per_m=50)
    assert await compute_exits(long_line, profile, finder(pois), routing) == []
    assert routing.calls == MAX_ROUTE_CALLS == 60


async def test_aceeasi_destinatie_nu_se_ruteaza_din_nou_dupa_ce_a_fost_pastrata() -> None:
    routing = FakeRouting()
    await compute_exits(LINE, PROFILE, finder([poi("sat", 3000, 300)]), routing)
    assert routing.calls == 2  # 1 km (too long) and 2 km (kept); nothing after that


async def test_rutarea_indisponibila_esueaza_calculul() -> None:
    error = AppError("routing_unavailable", 503, "down")
    with pytest.raises(RoutingFailedError) as raised:
        await compute_exits(LINE, PROFILE, finder([poi("sat", 3000, 300)]), FakeRouting(error))
    assert (raised.value.code, raised.value.status) == ("routing_unavailable", 503)


async def test_lipsa_rutei_sare_peste_destinatie() -> None:
    error = AppError("no_route", 422, "none")
    assert (
        await compute_exits(LINE, PROFILE, finder([poi("sat", 3000, 300)]), FakeRouting(error))
        == []
    )


async def test_jobul_se_reincearca_dupa_o_ora(monkeypatch: pytest.MonkeyPatch) -> None:
    async def failing(*args: Any, **kwargs: Any) -> str:
        raise RoutingFailedError(AppError("provider_not_configured", 503, "off"))

    monkeypatch.setattr(jobs, "compute_and_store", failing)
    monkeypatch.setattr(jobs, "database_of", lambda client: None)
    monkeypatch.setattr(jobs, "get_client", lambda: None)
    with pytest.raises(Retry) as raised:
        await jobs.compute_trail_exits({}, str(uuid.uuid4()))
    assert raised.value.defer_score == 3_600_000


def test_hash_urmareste_geometria() -> None:
    a, b = make_geom(6000), make_geom(6500)
    assert geometry_hash(a) == geometry_hash(make_geom(6000))
    assert geometry_hash(a) != geometry_hash(b)


# --- endpoint, with MongoDB (CI) --------------------------------------------------------------


async def trail_with_profile(db: Database, length_m: float = 6000) -> dict[str, Any]:
    trail = await trail_factory(db, geom=make_geom(length_m), length_m=round(length_m))
    profile = make_profile(trail_line(trail["geom"]).total)
    await db[m.TRAIL_PROFILES].insert_one(
        {
            "_id": trail["_id"],
            "sample_interval_m": 20,
            "distances_m": profile.distances_m,
            "elevations_m": profile.elevations_m,
        }
    )
    return trail


@pytest.fixture
def queued(app: Any) -> list[tuple[str, str, str]]:
    calls: list[tuple[str, str, str]] = []

    async def enqueue(function: str, trail_id: str, job_id: str) -> None:
        calls.append((function, trail_id, job_id))

    app.dependency_overrides[get_enqueue] = lambda: enqueue
    return calls


async def test_prima_cerere_da_202_apoi_200_cu_datele(
    client: AsyncClient, db: Database, queued: list[tuple[str, str, str]]
) -> None:
    trail = await trail_with_profile(db)
    lon, lat = north(3000, 300)
    await poi_factory(
        db, category="place", name="Satul de Jos", geom={"type": "Point", "coordinates": [lon, lat]}
    )
    url = f"/api/v1/trails/{trail['slug']}/exits"

    first = await client.get(url)
    assert first.status_code == 202
    assert first.json() == {"status": "computing"}
    assert first.headers["retry-after"] == "10"
    again = await client.get(url)  # still computing: not queued a second time
    assert again.status_code == 202
    assert len(queued) == 1

    await compute_and_store(db, trail["_id"], FakeRouting())
    done = await client.get(url)
    assert done.status_code == 200
    body = done.json()
    assert body["notice"] == "computed_unverified"
    assert body["computed_at"]
    assert [(i["at_distance_m"], i["to"]) for i in body["items"]] == [
        (2000, {"name": "Satul de Jos", "category": "place"})
    ]


async def test_schimbarea_geometriei_invalideaza_rezultatul(
    client: AsyncClient, db: Database, queued: list[tuple[str, str, str]]
) -> None:
    trail = await trail_with_profile(db)
    await compute_and_store(db, trail["_id"], FakeRouting())
    url = f"/api/v1/trails/{trail['slug']}/exits"
    assert (await client.get(url)).status_code == 200
    await db[m.TRAILS].update_one({"_id": trail["_id"]}, {"$set": {"geom": make_geom(6500)}})
    assert (await client.get(url)).status_code == 202
    assert len(queued) == 1


async def test_fara_profil_409_si_nimic_in_coada(
    client: AsyncClient, db: Database, queued: list[tuple[str, str, str]]
) -> None:
    trail = await trail_factory(db, geom=make_geom(6000))
    response = await client.get(f"/api/v1/trails/{trail['slug']}/exits")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "profile_not_ready"
    assert queued == []


async def test_rutarea_indisponibila_se_arata_ca_eroare(
    client: AsyncClient, db: Database, queued: list[tuple[str, str, str]]
) -> None:
    trail = await trail_with_profile(db)
    lon, lat = north(3000, 300)
    await poi_factory(db, category="place", geom={"type": "Point", "coordinates": [lon, lat]})
    error = AppError("routing_unavailable", 503, "down")
    with pytest.raises(RoutingFailedError):
        await compute_and_store(db, trail["_id"], FakeRouting(error))
    response = await client.get(f"/api/v1/trails/{trail['slug']}/exits")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "routing_unavailable"


async def test_404_si_410(
    client: AsyncClient, db: Database, queued: list[tuple[str, str, str]]
) -> None:
    assert (await client.get("/api/v1/trails/nu-exista/exits")).status_code == 404
    trail = await trail_factory(db, status="retired", retired_at=m.now())
    assert (await client.get(f"/api/v1/trails/{trail['slug']}/exits")).status_code == 410
