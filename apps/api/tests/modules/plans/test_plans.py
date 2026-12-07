"""/api/v1/plans: CRUD, access rules, routing, limit, statistics and validation."""

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import user_factory
from fastapi import Request
from httpx import AsyncClient
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.plans.service import MAX_PLANS, compute_stats

from .conftest import COORDS, ROUTED, WAYPOINTS, RouteSpy, plan_body

URL = "/api/v1/plans"
LoginAs = Any


async def logged_in(db: Database, login_as: LoginAs) -> Document:
    user = await user_factory(db)
    await login_as(user)
    return user


def error(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = response.json()["error"]
    return body


class _Anonymous:
    async def get_user(self, request: Request) -> None:
        return None


# --- statistics (no database) -------------------------------------------------------------


def test_stats_from_3d_coordinates() -> None:
    stats = compute_stats(COORDS, "hiking")
    assert stats.length_m > 1000
    assert (stats.min_ele_m, stats.max_ele_m) == (1250, 1500)
    assert stats.ascent_m == 250
    assert stats.descent_m == 0
    assert stats.duration_s is not None and stats.duration_s > 0


def test_stats_without_elevation_are_unknown_not_zero() -> None:
    stats = compute_stats([c[:2] for c in COORDS], "hiking")
    assert stats.length_m > 1000
    assert (stats.ascent_m, stats.descent_m) == (None, None)
    assert (stats.min_ele_m, stats.max_ele_m, stats.duration_s) == (None, None, None)


def test_stats_with_a_missing_elevation_are_unknown() -> None:
    coords = [COORDS[0], COORDS[1][:2], COORDS[2]]
    stats = compute_stats(coords, "hiking")
    assert (stats.ascent_m, stats.min_ele_m, stats.duration_s) == (None, None, None)


def test_bicycle_duration_is_unknown() -> None:
    assert compute_stats(COORDS, "bicycle").duration_s is None


# --- with the database --------------------------------------------------------------------


@pytest.mark.usefixtures("db")
class TestApi:
    async def test_requires_login(self, client: AsyncClient) -> None:
        for response in (
            await client.post(URL, json=plan_body()),
            await client.get(URL),
            await client.patch(f"{URL}/{uuid.uuid4()}", json={"name": "x"}),
            await client.delete(f"{URL}/{uuid.uuid4()}"),
        ):
            assert response.status_code == 401
            assert error(response)["code"] == "unauthorized"

    async def test_create_with_geometry_computes_stats(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        user = await logged_in(db, login_as)
        geometry = {"type": "LineString", "coordinates": COORDS}
        response = await client.post(URL, json=plan_body(geometry=geometry, description="Tură"))
        assert response.status_code == 201
        plan = response.json()
        assert plan["geometry"]["coordinates"] == COORDS
        assert plan["stats"]["min_ele_m"] == 1250
        assert plan["stats"]["ascent_m"] == 250
        assert plan["profile"] == "hiking"
        assert plan["visibility"] == "private"
        assert plan["share_url"] is None
        assert plan["waypoints"] == WAYPOINTS
        assert routing.calls == []
        stored = await db[PLANS].find_one({"_id": uuid.UUID(plan["id"])})
        assert stored is not None and stored["user_id"] == user["_id"]

    async def test_create_without_geometry_is_routed(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        response = await client.post(URL, json=plan_body(profile="running"))
        assert response.status_code == 201
        plan = response.json()
        assert plan["geometry"]["coordinates"] == ROUTED
        assert plan["stats"]["length_m"] == 1234
        assert len(routing.calls) == 1
        assert routing.calls[0][1] == "running"

    async def test_geometry_field_may_be_omitted(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        body = plan_body()
        del body["geometry"]
        assert (await client.post(URL, json=body)).status_code == 201
        assert len(routing.calls) == 1

    @pytest.mark.parametrize(
        ("code", "status"),
        [("no_route", 422), ("waypoint_not_snappable", 422), ("routing_unavailable", 503)],
    )
    async def test_routing_error_is_passed_on(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy,
        code: str, status: int,
    ) -> None:  # fmt: skip
        user = await logged_in(db, login_as)
        routing.error = AppError(code, status, "routing failed")
        response = await client.post(URL, json=plan_body())
        assert response.status_code == status
        assert error(response)["code"] == code
        assert await db[PLANS].count_documents({"user_id": user["_id"]}) == 0

    async def test_link_plan_has_share_url(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        plan = (await client.post(URL, json=plan_body(visibility="link"))).json()
        assert plan["share_url"] == f"http://localhost:3000/plan?plan={plan['id']}"

    @pytest.mark.parametrize(
        "overrides",
        [
            {"visibility": "public"},
            {"name": ""},
            {"name": "x" * 121},
            {"name": "   "},
            {"description": "x" * 2001},
            {"profile": "skiing"},
            {"waypoints": [WAYPOINTS[0]]},
            {"waypoints": [{"lon": 200, "lat": 45}, WAYPOINTS[1]]},
            {"waypoints": [WAYPOINTS[0]] * 51},
            {"geometry": {"type": "Point", "coordinates": [25, 45]}},
            {"geometry": {"type": "LineString", "coordinates": [[25, 45]]}},
            {"geometry": {"type": "LineString", "coordinates": [[25, 45, 1, 2], [25, 46]]}},
            {"geometry": {"type": "LineString", "coordinates": [[25, 95], [25, 46]]}},
            {"unknown_field": 1},
        ],
    )
    async def test_create_validation(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy,
        overrides: dict[str, Any],
    ) -> None:  # fmt: skip
        await logged_in(db, login_as)
        response = await client.post(URL, json=plan_body(**overrides))
        assert response.status_code == 422
        assert error(response)["code"] == "validation_error"
        assert routing.calls == []

    async def test_limit_of_500_plans(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        user = await logged_in(db, login_as)
        geometry = {"type": "LineString", "coordinates": COORDS}
        stats = compute_stats(COORDS, "hiking").model_dump()
        now = datetime.now(UTC)
        await db[PLANS].insert_many(
            [
                {
                    "_id": uuid.uuid4(),
                    "user_id": user["_id"],
                    "name": f"Plan {i}",
                    "description": None,
                    "profile": "hiking",
                    "waypoints": WAYPOINTS,
                    "geometry": geometry,
                    "stats": stats,
                    "visibility": "private",
                    "created_at": now,
                    "updated_at": now,
                }
                for i in range(MAX_PLANS)
            ]
        )
        response = await client.post(URL, json=plan_body())
        assert response.status_code == 422
        assert error(response)["code"] == "plan_limit_reached"
        assert routing.calls == []
        other = await user_factory(db)
        await login_as(other)
        assert (await client.post(URL, json=plan_body())).status_code == 201

    async def test_list_is_mine_newest_first_with_cursor(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        owner = await logged_in(db, login_as)
        ids = []
        for i in range(3):
            created = await client.post(URL, json=plan_body(name=f"Plan {i}"))
            ids.append(created.json()["id"])
            await asyncio.sleep(0.01)  # created_at has millisecond precision
        stranger = await user_factory(db)
        await login_as(stranger)
        await client.post(URL, json=plan_body(name="Al altcuiva"))
        await login_as(owner)

        first = (await client.get(URL, params={"limit": 2})).json()
        assert [p["id"] for p in first["items"]] == [ids[2], ids[1]]
        assert first["next_cursor"]
        assert "geometry" not in first["items"][0]
        assert "waypoints" not in first["items"][0]
        second = (await client.get(URL, params={"limit": 2, "cursor": first["next_cursor"]})).json()
        assert [p["id"] for p in second["items"]] == [ids[0]]
        assert second["next_cursor"] is None
        bad = await client.get(URL, params={"cursor": "nu-e-cursor"})
        assert bad.status_code == 422

    async def test_owner_reads_private_plan(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        response = await client.get(f"{URL}/{created['id']}")
        assert response.status_code == 200
        assert response.json() == created

    async def test_private_plan_of_someone_else_is_404(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        await login_as(await user_factory(db))
        response = await client.get(f"{URL}/{created['id']}")
        assert response.status_code == 404
        assert error(response)["code"] == "not_found"

    async def test_anonymous_cannot_read_private_plan(
        self, client: AsyncClient, db: Database, login_as: LoginAs, app: Any, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        app.state.session_backend = _Anonymous()
        response = await client.get(f"{URL}/{created['id']}")
        assert response.status_code == 404

    async def test_link_plan_is_readable_by_anyone_but_not_changeable(
        self, client: AsyncClient, db: Database, login_as: LoginAs, app: Any, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body(visibility="link"))).json()
        await login_as(await user_factory(db))
        assert (await client.get(f"{URL}/{created['id']}")).status_code == 200
        patched = await client.patch(f"{URL}/{created['id']}", json={"name": "Furat"})
        assert patched.status_code == 404
        assert (await client.delete(f"{URL}/{created['id']}")).status_code == 404
        listing = (await client.get(URL)).json()
        assert listing["items"] == []
        app.state.session_backend = _Anonymous()
        response = await client.get(f"{URL}/{created['id']}")
        assert response.status_code == 200
        assert response.json()["share_url"].endswith(f"/plan?plan={created['id']}")

    async def test_unknown_plan_is_404(
        self, client: AsyncClient, db: Database, login_as: LoginAs
    ) -> None:
        await logged_in(db, login_as)
        for response in (
            await client.get(f"{URL}/{uuid.uuid4()}"),
            await client.patch(f"{URL}/{uuid.uuid4()}", json={"name": "x"}),
            await client.delete(f"{URL}/{uuid.uuid4()}"),
        ):
            assert response.status_code == 404

    async def test_patch_metadata_keeps_geometry(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body(description="Veche"))).json()
        routing.calls.clear()
        response = await client.patch(
            f"{URL}/{created['id']}",
            json={"name": "Nou", "description": None, "visibility": "link"},
        )
        assert response.status_code == 200
        plan = response.json()
        assert plan["name"] == "Nou"
        assert plan["description"] is None
        assert plan["visibility"] == "link"
        assert plan["share_url"] is not None
        assert plan["geometry"] == created["geometry"]
        assert plan["stats"] == created["stats"]
        assert plan["updated_at"] >= created["updated_at"]
        assert routing.calls == []
        assert (await client.get(f"{URL}/{created['id']}")).json() == plan

    async def test_patch_to_private_removes_share_url(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body(visibility="link"))).json()
        plan = (await client.patch(f"{URL}/{created['id']}", json={"visibility": "private"})).json()
        assert plan["share_url"] is None

    async def test_patch_with_geometry_recomputes_stats(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        routing.calls.clear()
        geometry = {"type": "LineString", "coordinates": COORDS}
        plan = (await client.patch(f"{URL}/{created['id']}", json={"geometry": geometry})).json()
        assert plan["geometry"]["coordinates"] == COORDS
        assert plan["stats"]["ascent_m"] == 250
        assert routing.calls == []

    async def test_patch_waypoints_or_profile_reroutes(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        geometry = {"type": "LineString", "coordinates": COORDS}
        created = (await client.post(URL, json=plan_body(geometry=geometry))).json()
        moved = [WAYPOINTS[0], {"lon": 25.46, "lat": 45.41}, WAYPOINTS[1]]
        plan = (await client.patch(f"{URL}/{created['id']}", json={"waypoints": moved})).json()
        assert plan["geometry"]["coordinates"] == ROUTED
        assert len(plan["waypoints"]) == 3
        plan = (await client.patch(f"{URL}/{created['id']}", json={"profile": "mtb"})).json()
        assert plan["profile"] == "mtb"
        assert [c[1] for c in routing.calls] == ["hiking", "mtb"]
        plan = (await client.patch(f"{URL}/{created['id']}", json={"geometry": None})).json()
        assert len(routing.calls) == 3
        assert plan["geometry"]["coordinates"] == ROUTED

    async def test_patch_routing_error_changes_nothing(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body(name="Vechi"))).json()
        routing.error = AppError("no_route", 422, "No route.")
        response = await client.patch(
            f"{URL}/{created['id']}", json={"name": "Nou", "geometry": None}
        )
        assert response.status_code == 422
        assert error(response)["code"] == "no_route"
        stored = await db[PLANS].find_one({"_id": uuid.UUID(created["id"])})
        assert stored is not None and stored["name"] == "Vechi"

    @pytest.mark.parametrize(
        "patch",
        [
            {"visibility": "public"},
            {"name": None},
            {"profile": None},
            {"waypoints": None},
            {"visibility": None},
            {"name": ""},
            {"waypoints": [WAYPOINTS[0]]},
        ],
    )
    async def test_patch_validation(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy,
        patch: dict[str, Any],
    ) -> None:  # fmt: skip
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        response = await client.patch(f"{URL}/{created['id']}", json=patch)
        assert response.status_code == 422
        assert error(response)["code"] == "validation_error"

    async def test_delete(
        self, client: AsyncClient, db: Database, login_as: LoginAs, routing: RouteSpy
    ) -> None:
        await logged_in(db, login_as)
        created = (await client.post(URL, json=plan_body())).json()
        assert (await client.delete(f"{URL}/{created['id']}")).status_code == 204
        assert (await client.get(f"{URL}/{created['id']}")).status_code == 404
        assert (await client.delete(f"{URL}/{created['id']}")).status_code == 404

    async def test_schema_rejects_public_visibility(self, db: Database, login_as: LoginAs) -> None:
        user = await user_factory(db)
        now = datetime.now(UTC)
        with pytest.raises(Exception, match="validation"):
            await db[PLANS].insert_one(
                {
                    "_id": uuid.uuid4(),
                    "user_id": user["_id"],
                    "name": "x",
                    "description": None,
                    "profile": "hiking",
                    "waypoints": [],
                    "geometry": {"type": "LineString", "coordinates": COORDS},
                    "stats": compute_stats(COORDS, "hiking").model_dump(),
                    "visibility": "public",
                    "created_at": now,
                    "updated_at": now,
                }
            )
