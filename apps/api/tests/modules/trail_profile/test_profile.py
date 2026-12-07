"""GET /api/v1/trails/{slug}/profile: forward and reverse profiles, steepest sections, errors."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.trail_profile.service import (
    ProfileData,
    build_profile,
    etag_matches,
    interpolate,
    reverse,
    steepest,
    variant_etag,
)

from .conftest import DISTANCES, ELEVATIONS, make_profile, make_trail

DATA = ProfileData(20, DISTANCES, ELEVATIONS, [(0, 25), (26, 51)])
TRAIL: dict[str, Any] = {"_id": uuid.uuid4(), "ascent_m": 52, "descent_m": 100}

# --- pure functions: no database needed ------------------------------------------------------


def test_invers_oglindeste_distantele_altitudinile_si_portiunile() -> None:
    back = reverse(DATA)
    total = DISTANCES[-1]
    assert back.distances_m == [total - d for d in reversed(DISTANCES)]
    assert back.distances_m[0] == 0
    assert back.elevations_m == list(reversed(ELEVATIONS))
    assert back.parts == [(0, 25), (26, 51)]  # equal-sized parts mirror onto each other
    assert reverse(back).distances_m == DISTANCES
    assert reverse(back).elevations_m == ELEVATIONS


def test_invers_cu_portiuni_inegale() -> None:
    data = ProfileData(20, [0.0, 20.0, 40.0, 60.0, 80.0], [1, 2, 3, 4, 5], [(0, 1), (2, 4)])
    assert reverse(data).parts == [(0, 2), (3, 4)]


def test_urcare_si_coborare_se_schimba_intre_ele() -> None:
    forward = build_profile(DATA, TRAIL, "forward")
    backward = build_profile(DATA, TRAIL, "reverse")
    assert (forward.ascent_m, forward.descent_m) == (52, 100)
    assert (backward.ascent_m, backward.descent_m) == (100, 52)
    assert backward.direction == "reverse"


def test_fara_valori_salvate_se_calculeaza_din_profil() -> None:
    profile = build_profile(DATA, {"_id": uuid.uuid4()}, "forward")
    assert profile.ascent_m == 48  # 3 m hysteresis; the 50 m jump over the gap is not counted
    assert profile.descent_m == 100


def test_fara_altitudini_urcarea_ramane_necunoscuta() -> None:
    data = ProfileData(20, [0.0, 20.0, 40.0], [None, None, None], [(0, 2)])
    profile = build_profile(data, {"_id": uuid.uuid4()}, "forward")
    assert profile.ascent_m is None
    assert profile.descent_m is None
    assert profile.steepest == []


def test_cele_mai_abrupte_ferestre_nu_traverseaza_golul() -> None:
    sections = steepest(DATA)
    assert len(sections) == 3
    assert sections[0].grade_pct == -20.0
    assert all(s.end_m <= 500 or s.start_m >= 520 for s in sections)
    ordered = sorted(sections, key=lambda s: s.start_m)
    assert all(a.end_m <= b.start_m for a, b in zip(ordered, ordered[1:], strict=False))
    assert [abs(s.grade_pct) for s in sections] == sorted(
        (abs(s.grade_pct) for s in sections), reverse=True
    )


def test_in_sens_invers_panta_isi_schimba_semnul() -> None:
    forward = {(s.grade_pct) for s in steepest(DATA)}
    backward = steepest(reverse(DATA))
    assert -20.0 in forward
    assert backward[0].grade_pct == 20.0


def test_interpolare() -> None:
    assert interpolate(DATA, 0) == 1000
    assert interpolate(DATA, 10) == 1001
    assert interpolate(DATA, -5) == 1000
    assert interpolate(DATA, 9999) == ELEVATIONS[-1]
    data = ProfileData(20, [0.0, 20.0, 40.0], [1.0, None, 3.0], [(0, 2)])
    assert interpolate(data, 10) is None  # never filled across unknown samples
    assert interpolate(data, 20) is None


def test_etag_si_if_none_match() -> None:
    doc = {"_id": uuid.uuid4(), "updated_at": datetime(2026, 1, 1, tzinfo=UTC)}
    etag = variant_etag(doc, "profile-forward")
    assert etag != variant_etag(doc, "profile-reverse")
    later = {**doc, "updated_at": datetime(2026, 1, 2, tzinfo=UTC)}
    assert etag != variant_etag(later, "profile-forward")
    assert etag_matches(etag, etag)
    assert etag_matches(f'"x", {etag}', etag)
    assert etag_matches("*", etag)
    assert not etag_matches('"x"', etag)
    assert not etag_matches(None, etag)


# --- endpoint ---------------------------------------------------------------------------------

URL = "/api/v1/trails"


@pytest.mark.usefixtures("db")
async def test_profil_direct(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-profil", ascent_m=52, descent_m=100)
    await make_profile(db, trail)
    response = await client.get(f"{URL}/cu-profil/profile")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["direction"] == "forward"
    assert body["sample_interval_m"] == 20
    assert body["distances_m"] == DISTANCES
    assert body["elevations_m"] == ELEVATIONS
    assert body["parts"] == [
        {"start_index": 0, "end_index": 25},
        {"start_index": 26, "end_index": 51},
    ]
    assert (body["ascent_m"], body["descent_m"]) == (52, 100)
    assert body["steepest"][0]["grade_pct"] == -20.0
    assert response.headers["etag"]


@pytest.mark.usefixtures("db")
async def test_profil_invers(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-profil", ascent_m=52, descent_m=100)
    await make_profile(db, trail)
    body = (await client.get(f"{URL}/cu-profil/profile", params={"direction": "reverse"})).json()
    assert body["direction"] == "reverse"
    assert body["distances_m"][0] == 0
    assert body["distances_m"][-1] == DISTANCES[-1]
    assert body["elevations_m"] == list(reversed(ELEVATIONS))
    assert (body["ascent_m"], body["descent_m"]) == (100, 52)
    assert body["steepest"][0]["grade_pct"] == 20.0


@pytest.mark.usefixtures("db")
async def test_altitudine_necunoscuta_ramane_null(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-gol")
    await make_profile(
        db,
        trail,
        distances_m=[0.0, 20.0, 40.0],
        elevations_m=[1250.4, 1252.1, None],
        parts=[{"start_index": 0, "end_index": 2}],
    )
    body = (await client.get(f"{URL}/cu-gol/profile")).json()
    assert body["elevations_m"] == [1250.4, 1252.1, None]


@pytest.mark.usefixtures("db")
async def test_directie_invalida(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="x")
    response = await client.get(f"{URL}/x/profile", params={"direction": "sideways"})
    assert response.status_code == 422


@pytest.mark.usefixtures("db")
async def test_fara_profil_409(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="fara-profil")
    response = await client.get(f"{URL}/fara-profil/profile")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "profile_not_ready"


@pytest.mark.usefixtures("db")
async def test_profil_gol_409(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="gol")
    await make_profile(db, trail, distances_m=None, elevations_m=None, parts=[])
    assert (await client.get(f"{URL}/gol/profile")).status_code == 409


@pytest.mark.usefixtures("db")
async def test_404_si_410(client: AsyncClient, db: Database) -> None:
    await make_trail(db, slug="ascuns", status="hidden")
    await make_trail(
        db,
        slug="retras",
        name="Traseu vechi",
        status="retired",
        retired_at=datetime(2026, 5, 1, 12, 0, tzinfo=UTC),
    )
    for slug in ("ascuns", "nu-exista"):
        response = await client.get(f"{URL}/{slug}/profile")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "not_found"
    gone = await client.get(f"{URL}/retras/profile")
    assert gone.status_code == 410
    error = gone.json()["error"]
    assert error["code"] == "trail_retired"
    assert error["details"]["name"] == "Traseu vechi"
    assert error["details"]["retired_at"] == "2026-05-01T12:00:00Z"


@pytest.mark.usefixtures("db")
async def test_etag_si_304(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, slug="cu-etag")
    await make_profile(db, trail)
    first = await client.get(f"{URL}/cu-etag/profile")
    etag = first.headers["etag"]
    same = await client.get(f"{URL}/cu-etag/profile", headers={"If-None-Match": etag})
    assert same.status_code == 304
    assert same.content == b""
    # Each direction is its own representation.
    reverse_response = await client.get(
        f"{URL}/cu-etag/profile", params={"direction": "reverse"}, headers={"If-None-Match": etag}
    )
    assert reverse_response.status_code == 200
    assert reverse_response.headers["etag"] != etag
