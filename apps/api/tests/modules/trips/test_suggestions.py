"""Overnight suggestions and automatic split of a route into days."""

import uuid
from typing import Any

import pytest
from factories import poi_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.trips.suggestions import (
    Candidate,
    ElevationUnknownError,
    Route,
    near_route,
    split,
)
from pyproj import Geod

from .conftest import add_plan, add_trail, plan_day, trip_body

URL = "/api/v1/trips"
GEOD = Geod(ellps="WGS84")
LON, LAT = 25.40, 45.00
LoginAs = Any


def straight_route(km: int, elevation: float | None = 1000.0) -> list[list[float]]:
    """A flat route going north, one vertex per kilometre: walking time is 15 min per km."""
    points = [[LON, LAT, elevation]]
    for _ in range(km):
        lon, lat, _back = GEOD.fwd(points[-1][0], points[-1][1], 0, 1000)
        points.append([lon, lat, elevation])
    return points


def hut_at(km: float, route: list[list[float]], *, east_m: float = 0.0, **extra: Any) -> dict:
    """POI fields `km` kilometres along the straight route, `east_m` metres to the east."""
    lon, lat, _ = GEOD.fwd(route[0][0], route[0][1], 0, km * 1000)
    if east_m:
        lon, lat, _ = GEOD.fwd(lon, lat, 90, east_m)
    return {
        "category": "alpine_hut",
        "geom": {"type": "Point", "coordinates": [lon, lat]},
        **extra,
    }


def candidate(poi: dict, name: str) -> Candidate:
    lon, lat = poi["geom"]["coordinates"]
    return Candidate(id=name, name=name, category=poi["category"], lon=lon, lat=lat)


def error(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = response.json()["error"]
    return body


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


# --- the split itself (no database) -------------------------------------------------------


def test_60_km_route_with_3_huts_split_at_6_hours_picks_the_right_huts() -> None:
    points = straight_route(60)
    route = Route([(p[0], p[1], p[2]) for p in points])
    huts = [
        candidate(hut_at(10, points), "too early"),  # 2.5 h: outside the +-1.5 h window
        candidate(hut_at(22, points), "first night"),  # 5.5 h
        candidate(hut_at(46, points), "second night"),  # 11.5 h = 6 h after the first night
        candidate(hut_at(55, points), "too late"),
    ]
    days = split(route, near_route(route, huts), 6)
    assert [d.overnight.candidate.name if d.overnight else None for d in days] == [
        "first night",
        "second night",
        None,
    ]
    assert [d.day_number for d in days] == [1, 2, 3]
    assert sum(d.length_m for d in days) == pytest.approx(route.length_m, abs=3)


def test_without_a_fitting_hut_the_day_is_cut_at_the_target_with_no_overnight() -> None:
    points = straight_route(60)
    route = Route([(p[0], p[1], p[2]) for p in points])
    far = candidate(hut_at(24, points, east_m=500), "off the route")
    assert near_route(route, [far]) == []
    days = split(route, [], 6)
    assert [d.overnight for d in days] == [None, None, None]
    assert days[0].duration_s == pytest.approx(6 * 3600, abs=2)
    assert days[1].duration_s == pytest.approx(6 * 3600, abs=2)


def test_a_hut_within_300_m_counts_and_one_at_400_m_does_not() -> None:
    points = straight_route(60)
    route = Route([(p[0], p[1], p[2]) for p in points])
    near = candidate(hut_at(24, points, east_m=250), "near")
    far = candidate(hut_at(24, points, east_m=400), "far")
    placed = near_route(route, [near, far])
    assert [p.candidate.name for p in placed] == ["near"]
    assert placed[0].offset_m == pytest.approx(250, abs=5)


def test_a_short_route_is_one_day() -> None:
    points = straight_route(10)
    route = Route([(p[0], p[1], p[2]) for p in points])
    days = split(route, [], 6)
    assert len(days) == 1
    assert days[0].overnight is None
    assert days[0].length_m == pytest.approx(10_000, abs=5)


def test_unknown_elevation_is_not_guessed() -> None:
    with pytest.raises(ElevationUnknownError):
        Route([(p[0], p[1], p[2]) for p in straight_route(5, elevation=None)])


# --- POST /trips/suggest-split ------------------------------------------------------------


class TestSuggestSplit:
    async def test_split_of_a_plan_chooses_the_huts_and_ignores_other_categories(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        points = straight_route(60)
        plan = await add_plan(db, user["_id"], points)
        first = await poi_factory(db, name="Cabana A", **hut_at(22, points))
        second = await poi_factory(db, name="Refugiul B", **hut_at(46, points, category="shelter"))
        await poi_factory(db, name="Vârf", **hut_at(24, points, category="peak"))
        await poi_factory(db, name="Cabană veche", **hut_at(24, points, status="retired"))
        response = await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(plan["_id"]), "target_hours": 6}
        )
        assert response.status_code == 200
        days = response.json()["days"]
        assert [d["overnight_poi"] and d["overnight_poi"]["id"] for d in days] == [
            str(first["_id"]),
            str(second["_id"]),
            None,
        ]
        assert days[1]["overnight_poi"]["category"] == "shelter"
        assert [d["day_number"] for d in days] == [1, 2, 3]
        assert days[2]["end_distance_m"] == pytest.approx(60_000, abs=60)
        # Each day carries its own line, so that the client can save it as a plan.
        assert days[0]["geometry"][0][:2] == pytest.approx(points[0][:2], abs=1e-5)
        assert days[0]["geometry"][-1] == days[1]["geometry"][0]
        assert days[2]["geometry"][-1][:2] == pytest.approx(points[-1][:2], abs=1e-5)
        assert all(len(position) == 3 for position in days[1]["geometry"])

    async def test_without_a_fitting_hut_the_day_has_no_overnight(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        points = straight_route(60)
        plan = await add_plan(db, user["_id"], points)
        await poi_factory(db, **hut_at(5, points))
        response = await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(plan["_id"]), "target_hours": 6}
        )
        assert response.status_code == 200
        assert [d["overnight_poi"] for d in response.json()["days"]] == [None, None, None]

    async def test_previewing_does_not_change_any_trip(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        points = straight_route(60)
        plan = await add_plan(db, user["_id"], points)
        created = await client.post(URL, json=trip_body([plan_day(1, plan)]))
        before = (await client.get(f"{URL}/{created.json()['id']}")).json()
        await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(plan["_id"]), "target_hours": 6}
        )
        after = (await client.get(f"{URL}/{created.json()['id']}")).json()
        assert after == before
        assert len(after["days"]) == 1

    async def test_exactly_one_source_and_hours_between_4_and_9(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        await logged_in(db, login_as)
        plan_id = str(uuid.uuid4())
        for body in (
            {"target_hours": 6},
            {"plan_id": plan_id, "trail_id": plan_id, "target_hours": 6},
            {"plan_id": plan_id, "target_hours": 3},
            {"plan_id": plan_id, "target_hours": 10},
        ):
            response = await client.post(f"{URL}/suggest-split", json=body)
            assert response.status_code == 422
            assert error(response)["code"] == "validation_error"

    async def test_a_plan_of_someone_else_does_not_exist(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        other = await user_factory(db)
        plan = await add_plan(db, other["_id"], straight_route(20))
        await logged_in(db, login_as)
        response = await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(plan["_id"]), "target_hours": 6}
        )
        assert response.status_code == 422
        assert error(response)["code"] == "trip_item_not_found"

    async def test_a_plan_without_elevations_cannot_be_split(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], [c[:2] for c in straight_route(20)])
        response = await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(plan["_id"]), "target_hours": 6}
        )
        assert response.status_code == 422
        assert error(response)["code"] == "elevation_unknown"

    async def test_a_trail_without_a_profile_is_not_ready(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        await logged_in(db, login_as)
        trail = await add_trail(db, straight_route(20))
        response = await client.post(
            f"{URL}/suggest-split", json={"trail_id": str(trail["_id"]), "target_hours": 6}
        )
        assert response.status_code == 409
        assert error(response)["code"] == "profile_not_ready"

    async def test_requires_login(self, client: AsyncClient) -> None:
        response = await client.post(
            f"{URL}/suggest-split", json={"plan_id": str(uuid.uuid4()), "target_hours": 6}
        )
        assert response.status_code == 401


# --- GET /trips/{id}/overnight-suggestions -------------------------------------------------


class TestOvernightSuggestions:
    async def test_only_the_requested_categories_within_1000_m_nearest_first(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        points = straight_route(10)
        plan = await add_plan(db, user["_id"], points)
        trip = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()
        await poi_factory(db, name="Departe", **hut_at(10.8, points, category="camp_site"))
        await poi_factory(db, name="Aproape", **hut_at(10.2, points, category="alpine_hut"))
        await poi_factory(db, name="Refugiu", **hut_at(10.5, points, category="wilderness_hut"))
        await poi_factory(db, name="Adăpost", **hut_at(9.9, points, category="shelter"))
        await poi_factory(db, name="Prea departe", **hut_at(11.5, points))
        await poi_factory(db, name="Izvor", **hut_at(10.1, points, category="spring"))
        await poi_factory(db, name="Ascuns", **hut_at(10.1, points, status="retired"))
        response = await client.get(f"{URL}/{trip['id']}/overnight-suggestions", params={"day": 1})
        assert response.status_code == 200
        body = response.json()
        assert body["day_number"] == 1
        assert [i["name"] for i in body["items"]] == ["Adăpost", "Aproape", "Refugiu", "Departe"]
        assert [i["distance_m"] for i in body["items"]] == sorted(
            i["distance_m"] for i in body["items"]
        )
        assert body["items"][0]["distance_m"] == pytest.approx(100, abs=5)

    async def test_unknown_day_and_other_users_trips(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], straight_route(5))
        trip = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()
        missing = await client.get(f"{URL}/{trip['id']}/overnight-suggestions", params={"day": 2})
        assert missing.status_code == 404
        assert error(missing)["code"] == "day_not_found"
        invalid = await client.get(f"{URL}/{trip['id']}/overnight-suggestions", params={"day": 0})
        assert invalid.status_code == 422
        stranger = await client.get(
            f"{URL}/{uuid.uuid4()}/overnight-suggestions", params={"day": 1}
        )
        assert stranger.status_code == 404
        assert error(stranger)["code"] == "not_found"

    async def test_requires_login(self, client: AsyncClient) -> None:
        response = await client.get(
            f"{URL}/{uuid.uuid4()}/overnight-suggestions", params={"day": 1}
        )
        assert response.status_code == 401
