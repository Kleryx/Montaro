"""/api/v1/trips: statistics, totals, warnings, validation, access rules and GPX."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from defusedxml import ElementTree
from factories import poi_factory, trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.modules.trips.schema import TRIPS
from montaro_api.modules.trips.schemas import Day, Stats
from montaro_api.modules.trips.service import totals, warnings

from .conftest import DAY1, DAY2, DAY3, add_plan, add_trail, plan_day, trail_day, trip_body

URL = "/api/v1/trips"
GPX = "{http://www.topografix.com/GPX/1/1}"
LoginAs = Any


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


def error(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = response.json()["error"]
    return body


async def three_days(db: Database, user: Document) -> list[dict[str, Any]]:
    """Day 1 a trail, days 2 and 3 plans; day 2 ends 850 m away from where day 3 starts."""
    trail = await add_trail(db, DAY1)
    plan2 = await add_plan(db, user["_id"], DAY2, name="Spre Omu")
    plan3 = await add_plan(db, user["_id"], DAY3, name="Spre Vârful Moldoveanu")
    return [trail_day(1, trail), plan_day(2, plan2), plan_day(3, plan3)]


def day(stats: dict[str, int | None] | None) -> Day:
    return Day(
        day_number=1,
        plan=None,
        trail=None,
        overnight_poi=None,
        stats=Stats(**stats) if stats else None,
        notes=None,
    )


# --- totals and warnings (no database) ----------------------------------------------------


def test_totals_are_sums() -> None:
    a = {"length_m": 10, "ascent_m": 1, "descent_m": 2, "duration_s": 3}
    b = {"length_m": 20, "ascent_m": 4, "descent_m": 5, "duration_s": 6}
    result = totals([day(a), day(b)])
    assert result.model_dump() == {
        "length_m": 30,
        "ascent_m": 5,
        "descent_m": 7,
        "duration_s": 9,
    }


def test_total_is_unknown_when_one_day_does_not_know_it() -> None:
    a = {"length_m": 10, "ascent_m": 1, "descent_m": 2, "duration_s": 3}
    b = {"length_m": 20, "ascent_m": None, "descent_m": 5, "duration_s": 6}
    result = totals([day(a), day(b)])
    assert result.ascent_m is None
    assert result.length_m == 30


def test_a_day_without_stats_makes_every_total_unknown() -> None:
    a = {"length_m": 10, "ascent_m": 1, "descent_m": 2, "duration_s": 3}
    assert totals([day(a), day(None)]).model_dump() == dict.fromkeys(a)


def test_warning_only_above_200_m() -> None:
    near = ((25.0, 45.0), (25.1, 45.1))
    just_over = ((25.1, 45.1 + 0.0023), (25.2, 45.2))  # about 255 m
    close = ((25.1, 45.1 + 0.0010), (25.2, 45.2))  # about 111 m
    assert [w.day_number for w in warnings([near, just_over])] == [1]
    assert warnings([near, close]) == []


def test_unknown_ends_give_no_warning() -> None:
    near = ((25.0, 45.0), (25.1, 45.1))
    assert warnings([near, None, near]) == []


# --- with the database --------------------------------------------------------------------


@pytest.mark.usefixtures("db")
class TestApi:
    async def test_requires_login(self, client: AsyncClient) -> None:
        trip_id = uuid.uuid4()
        for response in (
            await client.post(URL, json=trip_body([{"day_number": 1, "plan_id": str(trip_id)}])),
            await client.get(URL),
            await client.get(f"{URL}/{trip_id}"),
            await client.patch(f"{URL}/{trip_id}", json={"name": "x"}),
            await client.delete(f"{URL}/{trip_id}"),
            await client.get(f"{URL}/{trip_id}/gpx"),
        ):
            assert response.status_code == 401
            assert error(response)["code"] == "unauthorized"

    async def test_three_day_trip_has_stats_and_totals(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        days = await three_days(db, user)
        poi = await poi_factory(db, name="Cabana Omu", category="alpine_hut")
        days[0]["overnight_poi_id"] = str(poi["_id"])
        days[1]["notes"] = "Plecare la 7:00"
        response = await client.post(URL, json=trip_body(days))
        assert response.status_code == 201
        trip = response.json()
        assert trip["name"] == "Creasta în 3 zile"
        assert trip["start_date"] == "2026-08-10"
        assert [d["day_number"] for d in trip["days"]] == [1, 2, 3]
        first, second, third = trip["days"]
        assert first["trail"]["name"] == "Creasta Bucegilor"
        assert first["plan"] is None
        assert first["stats"] == {
            "length_m": 5000,
            "ascent_m": 600,
            "descent_m": 100,
            "duration_s": 7200,
        }
        assert first["overnight_poi"] == {
            "id": str(poi["_id"]),
            "name": "Cabana Omu",
            "category": "alpine_hut",
        }
        assert second["plan"]["name"] == "Spre Omu"
        assert second["trail"] is None
        assert second["overnight_poi"] is None
        assert second["notes"] == "Plecare la 7:00"
        assert second["stats"]["length_m"] == second["plan"]["stats"]["length_m"]
        assert second["stats"]["ascent_m"] == second["plan"]["stats"]["ascent_m"] == 0
        assert second["stats"]["descent_m"] == 300
        assert third["stats"]["ascent_m"] == 600
        expected = {
            key: sum(d["stats"][key] for d in trip["days"])
            for key in ("length_m", "ascent_m", "descent_m", "duration_s")
        }
        assert trip["totals"] == expected
        assert trip["totals"]["ascent_m"] == 1200
        assert trip["totals"]["descent_m"] == 400
        assert trip["totals"]["length_m"] > 5000
        stored = await db[TRIPS].find_one({"_id": uuid.UUID(trip["id"])})
        assert stored is not None and stored["user_id"] == user["_id"]

    async def test_unconnected_days_give_a_warning_with_the_gap(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        days = await three_days(db, user)
        trip = (await client.post(URL, json=trip_body(days))).json()
        # Day 1 -> 2 are joined (0 m); the end of day 2 is 850 m from the start of day 3.
        assert len(trip["warnings"]) == 1
        warning = trip["warnings"][0]
        assert warning["code"] == "day_not_connected"
        assert warning["day_number"] == 2
        assert 840 <= warning["gap_m"] <= 860

    async def test_connected_days_have_no_warning(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        trail = await add_trail(db, DAY1)
        plan = await add_plan(db, user["_id"], DAY2)
        trip = (
            await client.post(URL, json=trip_body([trail_day(1, trail), plan_day(2, plan)]))
        ).json()
        assert trip["warnings"] == []

    async def test_unknown_figure_is_null_not_zero(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        trail = await add_trail(db, DAY1, ascent_m=None, duration_s=None)
        plan = await add_plan(db, user["_id"], DAY2)
        trip = (
            await client.post(URL, json=trip_body([trail_day(1, trail), plan_day(2, plan)]))
        ).json()
        assert trip["days"][0]["stats"]["ascent_m"] is None
        assert trip["totals"]["ascent_m"] is None
        assert trip["totals"]["duration_s"] is None
        assert trip["totals"]["length_m"] == 5000 + trip["days"][1]["stats"]["length_m"]

    async def test_start_date_may_be_null_and_notes_omitted(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        body = trip_body([plan_day(1, plan)], start_date=None)
        trip = (await client.post(URL, json=body)).json()
        assert trip["start_date"] is None
        assert trip["days"][0]["notes"] is None

    async def test_day_with_both_or_neither_item_is_invalid(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        trail = await add_trail(db, DAY1)
        both = {"day_number": 1, "plan_id": str(plan["_id"]), "trail_id": str(trail["_id"])}
        for days in ([both], [{"day_number": 1}]):
            response = await client.post(URL, json=trip_body(days))
            assert response.status_code == 422
            assert error(response)["code"] == "validation_error"
        assert await db[TRIPS].count_documents({}) == 0

    @pytest.mark.parametrize(
        "overrides",
        [
            {"name": ""},
            {"name": "x" * 121},
            {"start_date": "10-08-2026"},
            {"days": []},
            {"extra": 1},
        ],
    )
    async def test_invalid_bodies(
        self, client: AsyncClient, db: Database, login_as: LoginAs, overrides: dict[str, Any]
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        body = {**trip_body([plan_day(1, plan)]), **overrides}
        response = await client.post(URL, json=body)
        assert response.status_code == 422
        assert error(response)["code"] == "validation_error"

    async def test_day_numbers_notes_and_length_limits(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        bad_days = [
            [plan_day(2, plan)],  # does not start at 1
            [plan_day(1, plan), plan_day(1, plan)],  # repeated
            [plan_day(1, plan), plan_day(3, plan)],  # gap
            [plan_day(1, plan, notes="x" * 1001)],
            [plan_day(n, plan) for n in range(1, 32)],  # 31 days
        ]
        for days in bad_days:
            response = await client.post(URL, json=trip_body(days))
            assert response.status_code == 422, days
            assert error(response)["code"] == "validation_error"
        thirty = [plan_day(n, plan) for n in range(30, 0, -1)]
        response = await client.post(URL, json=trip_body(thirty))
        assert response.status_code == 201
        assert [d["day_number"] for d in response.json()["days"]] == list(range(1, 31))

    async def test_plans_of_others_cannot_be_added(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        await logged_in(db, login_as)
        other = await user_factory(db)
        private = await add_plan(db, other["_id"], DAY2)
        shared = await add_plan(db, other["_id"], DAY2, visibility="link")
        for plan in (private, shared):
            response = await client.post(URL, json=trip_body([plan_day(1, plan)]))
            assert response.status_code == 422
            assert error(response)["code"] == "trip_item_not_found"
            assert error(response)["details"] == {"day_number": 1, "field": "plan_id"}
        assert await db[TRIPS].count_documents({}) == 0

    async def test_missing_items_are_not_found(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        retired = await trail_factory(db, status="retired")
        hidden = await trail_factory(db, status="hidden")
        ghost = {"_id": uuid.uuid4()}
        cases = [
            ([plan_day(1, ghost)], "plan_id"),
            ([trail_day(1, ghost)], "trail_id"),
            ([trail_day(1, retired)], "trail_id"),
            ([trail_day(1, hidden)], "trail_id"),
            ([plan_day(1, plan, overnight_poi_id=str(uuid.uuid4()))], "overnight_poi_id"),
        ]
        for days, field in cases:
            response = await client.post(URL, json=trip_body(days))
            assert response.status_code == 422, days
            assert error(response)["code"] == "trip_item_not_found"
            assert error(response)["details"]["field"] == field

    async def test_read_list_and_order(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        ids = []
        for name in ("Prima", "A doua", "A treia"):
            body = trip_body([plan_day(1, plan)], name=name)
            ids.append((await client.post(URL, json=body)).json()["id"])
        for minute, trip_id in enumerate(ids):  # distinct creation times, oldest first
            await db[TRIPS].update_one(
                {"_id": uuid.UUID(trip_id)},
                {"$set": {"created_at": datetime(2026, 5, 1, 10, minute, tzinfo=UTC)}},
            )
        other = await user_factory(db)
        other_plan = await add_plan(db, other["_id"], DAY2)
        await db[TRIPS].insert_one(
            {
                "_id": uuid.uuid4(),
                "user_id": other["_id"],
                "name": "Al altcuiva",
                "start_date": None,
                "days": [
                    {
                        "day_number": 1,
                        "plan_id": other_plan["_id"],
                        "trail_id": None,
                        "overnight_poi_id": None,
                        "notes": None,
                    }
                ],
                "created_at": plan["created_at"],
                "updated_at": plan["created_at"],
            }
        )
        page = (await client.get(URL, params={"limit": 2})).json()
        assert [t["id"] for t in page["items"]] == ids[::-1][:2]
        assert page["next_cursor"] is not None
        rest = (await client.get(URL, params={"limit": 2, "cursor": page["next_cursor"]})).json()
        assert [t["id"] for t in rest["items"]] == [ids[0]]
        assert rest["next_cursor"] is None
        one = await client.get(f"{URL}/{ids[0]}")
        assert one.status_code == 200
        assert one.json()["name"] == "Prima"

    async def test_trips_of_others_do_not_exist(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        owner = await user_factory(db)
        await login_as(owner)
        plan = await add_plan(db, owner["_id"], DAY2)
        trip_id = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()["id"]
        await login_as(await user_factory(db))
        for response in (
            await client.get(f"{URL}/{trip_id}"),
            await client.get(f"{URL}/{trip_id}/gpx"),
            await client.patch(f"{URL}/{trip_id}", json={"name": "Furat"}),
            await client.delete(f"{URL}/{trip_id}"),
            await client.get(f"{URL}/{uuid.uuid4()}"),
        ):
            assert response.status_code == 404
            assert error(response)["code"] == "not_found"
        assert (await client.get(URL)).json()["items"] == []
        stored = await db[TRIPS].find_one({"_id": uuid.UUID(trip_id)})
        assert stored is not None and stored["name"] == "Creasta în 3 zile"

    async def test_patch(self, client: AsyncClient, db: Database, login_as: LoginAs) -> None:
        user = await logged_in(db, login_as)
        days = await three_days(db, user)
        trip = (await client.post(URL, json=trip_body(days))).json()
        url = f"{URL}/{trip['id']}"

        renamed = await client.patch(url, json={"name": "Altă tură", "start_date": None})
        assert renamed.status_code == 200
        assert renamed.json()["name"] == "Altă tură"
        assert renamed.json()["start_date"] is None
        assert len(renamed.json()["days"]) == 3

        shorter = await client.patch(url, json={"days": days[:2]})
        assert [d["day_number"] for d in shorter.json()["days"]] == [1, 2]
        assert shorter.json()["warnings"] == []
        assert shorter.json()["name"] == "Altă tură"

        for body in ({"name": None}, {"days": None}, {"days": []}, {"extra": 1}):
            assert (await client.patch(url, json=body)).status_code == 422
        other_plan = await add_plan(db, (await user_factory(db))["_id"], DAY2)
        stolen = await client.patch(url, json={"days": [plan_day(1, other_plan)]})
        assert stolen.status_code == 422
        assert error(stolen)["code"] == "trip_item_not_found"
        assert len((await client.get(url)).json()["days"]) == 2

    async def test_delete(self, client: AsyncClient, db: Database, login_as: LoginAs) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        trip_id = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()["id"]
        assert (await client.delete(f"{URL}/{trip_id}")).status_code == 204
        assert (await client.get(f"{URL}/{trip_id}")).status_code == 404
        assert (await client.delete(f"{URL}/{trip_id}")).status_code == 404

    async def test_a_deleted_plan_reads_as_unknown(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        days = await three_days(db, user)
        trip_id = (await client.post(URL, json=trip_body(days))).json()["id"]
        await db["plans"].delete_one({"_id": uuid.UUID(days[1]["plan_id"])})
        trip = (await client.get(f"{URL}/{trip_id}")).json()
        assert trip["days"][1]["plan"] is None
        assert trip["days"][1]["stats"] is None
        assert trip["totals"] == dict.fromkeys(trip["totals"])
        assert trip["warnings"] == []

    async def test_gpx_has_a_track_per_day_and_the_overnight_places(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        days = await three_days(db, user)
        hut = await poi_factory(db, name="Cabana Omu", category="alpine_hut", ele_m=2505)
        days[0]["overnight_poi_id"] = str(hut["_id"])
        days[1]["overnight_poi_id"] = str(hut["_id"])
        trip_id = (await client.post(URL, json=trip_body(days))).json()["id"]

        response = await client.get(f"{URL}/{trip_id}/gpx")
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/gpx+xml")
        assert "attachment" in response.headers["content-disposition"]
        root = ElementTree.fromstring(response.text)
        tracks = root.findall(f"{GPX}trk")
        assert [t.findtext(f"{GPX}name") for t in tracks] == [
            "Ziua 1 – Creasta Bucegilor",
            "Ziua 2 – Spre Omu",
            "Ziua 3 – Spre Vârful Moldoveanu",
        ]
        assert all(t.findall(f"{GPX}trkseg/{GPX}trkpt") for t in tracks)
        waypoints = root.findall(f"{GPX}wpt")
        assert len(waypoints) == 2
        assert waypoints[0].findtext(f"{GPX}name") == "Cabana Omu"
        assert waypoints[0].findtext(f"{GPX}type") == "alpine_hut"
        assert "OpenStreetMap" in response.text

    async def test_gpx_in_english(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2, name="To Omu")
        trip_id = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()["id"]
        response = await client.get(f"{URL}/{trip_id}/gpx", headers={"Accept-Language": "en"})
        assert "<name>Day 1 – To Omu</name>" in response.text

    async def test_gpx_fails_when_a_day_vanished(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        user = await logged_in(db, login_as)
        plan = await add_plan(db, user["_id"], DAY2)
        trip_id = (await client.post(URL, json=trip_body([plan_day(1, plan)]))).json()["id"]
        await db["plans"].delete_one({"_id": plan["_id"]})
        response = await client.get(f"{URL}/{trip_id}/gpx")
        assert response.status_code == 422
        assert error(response)["code"] == "trip_item_not_found"
