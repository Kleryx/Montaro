"""/api/v1/groups: creation, invitations, joining, RSVP, access rules, limits, checkpoints and
roll calls."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.groups import service
from montaro_api.modules.groups.schema import (
    GROUP_CHECKPOINTS,
    GROUP_INVITES,
    GROUP_MEMBERS,
    GROUP_ROLL_CALLS,
    GROUPS,
    MAX_MEMBERS,
)
from montaro_api.modules.groups.schemas import GroupCreate, GroupPatch, RollCallIn
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError, WriteError

from .conftest import URL, LoginAs, Scene, add_plan, error, group_body

# --- models and helpers (no database) -----------------------------------------------------------


def test_group_body_is_valid_and_name_is_trimmed() -> None:
    group = GroupCreate.model_validate(group_body(name="  Tură de sâmbătă  "))
    assert group.name == "Tură de sâmbătă"
    assert group.start_at == datetime(2026, 7, 18, 3, 0, tzinfo=UTC)


def test_naive_start_is_read_as_utc() -> None:
    group = GroupCreate.model_validate(group_body(start_at="2026-07-18T06:00:00"))
    assert group.start_at == datetime(2026, 7, 18, 6, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 81},
        {"notes": "x" * 2001},
        {"start_at": "nu e o dată"},
        {"meeting_point": {"lon": 200, "lat": 45}},
        {"meeting_point": {"lon": 25, "lat": 95}},
        {"plan_id": "nu-e-uuid"},
        {"organizer": "eu"},
    ],
)
def test_invalid_create_bodies_are_rejected(overrides: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        GroupCreate.model_validate(group_body(**overrides))


def test_notes_and_name_at_the_limits_are_accepted() -> None:
    group = GroupCreate.model_validate(group_body(name="x" * 80, notes="y" * 2000))
    assert len(group.name) == 80 and group.notes is not None and len(group.notes) == 2000


def test_patch_cannot_null_the_required_fields() -> None:
    for field in ("name", "start_at"):
        with pytest.raises(ValidationError):
            GroupPatch.model_validate({field: None})
    patch = GroupPatch.model_validate({"notes": None, "plan_id": None})
    assert patch.model_fields_set == {"notes", "plan_id"}


def test_token_is_hashed_and_long() -> None:
    token = service.new_token()
    assert len(token) >= 43 and token != service.new_token()
    assert service.token_hash(token) == service.token_hash(token)
    assert token.encode() not in service.token_hash(token)


def test_invite_url_carries_the_token() -> None:
    assert service.invite_url("abc").endswith("/groups/join?token=abc")


def test_roll_call_id_checks() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    now = datetime.now(UTC)

    def check(present: list[uuid.UUID], absent: list[uuid.UUID]) -> None:
        body = RollCallIn(
            checkpoint_id=uuid.uuid4(),
            taken_at=now,
            present_user_ids=present,
            absent_user_ids=absent,
        )
        service._check_roll_call_ids(body, {a, b})

    check([a], [b])
    check([], [])
    for present, absent, issue in (
        ([a, a], [], "duplicate"),
        ([a], [a], "also_present"),
        ([c], [], "not_a_member"),
        ([], [c], "not_a_member"),
    ):
        with pytest.raises(AppError) as caught:
            check(present, absent)
        assert caught.value.status == 422
        assert caught.value.details["fields"][0]["issue"] == issue


# --- with the database --------------------------------------------------------------------------


@pytest.mark.usefixtures("db")
class TestAccess:
    async def test_requires_login(self, client: AsyncClient) -> None:
        gid = uuid.uuid4()
        calls = [
            client.post(URL, json=group_body()),
            client.get(URL),
            client.get(f"{URL}/{gid}"),
            client.patch(f"{URL}/{gid}", json={"name": "x"}),
            client.delete(f"{URL}/{gid}"),
            client.post(f"{URL}/{gid}/invites"),
            client.post(f"{URL}/join", json={"token": "x"}),
            client.post(f"{URL}/{gid}/rsvp", json={"status": "going"}),
            client.delete(f"{URL}/{gid}/members/{uuid.uuid4()}"),
            client.put(f"{URL}/{gid}/checkpoints", json={"checkpoints": []}),
            client.post(
                f"{URL}/{gid}/roll-calls",
                json={"checkpoint_id": str(uuid.uuid4()), "taken_at": "2026-07-18T08:00:00Z"},
            ),
        ]
        for call in calls:
            response = await call
            assert response.status_code == 401
            assert error(response)["code"] == "unauthorized"

    async def test_non_members_get_403_not_a_member_everywhere(self, scene: Scene) -> None:
        await scene.start()
        stranger = await user_factory(scene.db)
        await scene.act_as(stranger)
        client = scene.client
        responses = [
            await client.get(scene.url),
            await client.patch(scene.url, json={"name": "altceva"}),
            await client.delete(scene.url),
            await client.post(f"{scene.url}/invites"),
            await client.post(f"{scene.url}/rsvp", json={"status": "going"}),
            await client.delete(f"{scene.url}/members/{scene.organizer['_id']}"),
            await client.put(f"{scene.url}/checkpoints", json={"checkpoints": []}),
            await client.post(
                f"{scene.url}/roll-calls",
                json={
                    "checkpoint_id": str(uuid.uuid4()),
                    "taken_at": "2026-07-18T08:00:00Z",
                },
            ),
        ]
        for response in responses:
            assert response.status_code == 403, response.text
            assert error(response)["code"] == "not_a_member"
        # Nothing changed.
        group = await scene.db[GROUPS].find_one({"_id": uuid.UUID(scene.group_id)})
        assert group is not None and group["name"] == "Spre Cabana Caraiman"

    async def test_missing_group_is_404(
        self, client: AsyncClient, login_as: LoginAs, db: Database
    ) -> None:
        await login_as(await user_factory(db))
        response = await client.get(f"{URL}/{uuid.uuid4()}")
        assert response.status_code == 404
        assert error(response)["code"] == "not_found"

    async def test_members_cannot_use_organizer_actions(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        await scene.act_as(member)
        client = scene.client
        responses = [
            await client.patch(scene.url, json={"name": "altceva"}),
            await client.delete(scene.url),
            await client.post(f"{scene.url}/invites"),
            await client.put(f"{scene.url}/checkpoints", json={"checkpoints": []}),
            await client.delete(f"{scene.url}/members/{scene.organizer['_id']}"),
        ]
        for response in responses:
            assert response.status_code == 403, response.text
            assert error(response)["code"] == "forbidden"
        assert await scene.db[GROUPS].count_documents({"_id": uuid.UUID(scene.group_id)}) == 1


@pytest.mark.usefixtures("db")
class TestCreate:
    async def test_creator_is_the_organizer(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.get(scene.url)
        assert response.status_code == 200
        body = response.json()
        assert body["name"] == "Spre Cabana Caraiman"
        assert body["start_at"] == "2026-07-18T03:00:00Z"
        assert body["meeting_point"] == {"lon": 25.457, "lat": 45.404, "label": "Gara Bușteni"}
        assert body["plan"] is None and body["trail"] is None
        assert body["checkpoints"] == []
        assert body["members"] == [
            {
                "user_id": str(scene.organizer["_id"]),
                "display_name": "Ioana Organizatoarea",
                "role": "organizer",
                "rsvp": None,
            }
        ]

    async def test_minimal_body(self, client: AsyncClient, login_as: LoginAs, db: Database) -> None:
        await login_as(await user_factory(db))
        response = await client.post(
            URL, json={"name": "Doar eu", "start_at": "2026-08-01T05:00:00Z"}
        )
        assert response.status_code == 201
        body = response.json()
        assert (body["meeting_point"], body["notes"], body["plan"], body["trail"]) == (
            None,
            None,
            None,
            None,
        )

    async def test_invalid_body_is_422(
        self, client: AsyncClient, login_as: LoginAs, db: Database
    ) -> None:
        await login_as(await user_factory(db))
        for overrides in (
            {"name": ""},
            {"name": "x" * 81},
            {"notes": "x" * 2001},
            {"start_at": "azi"},
        ):
            response = await client.post(URL, json=group_body(**overrides))
            assert response.status_code == 422, overrides
            assert error(response)["code"] == "validation_error"

    async def test_with_plan_and_trail(self, scene: Scene) -> None:
        organizer = await user_factory(scene.db, display_name="Ioana Organizatoarea")
        await scene.login_as(organizer)
        plan_id = await add_plan(scene.db, organizer["_id"])
        trail = await trail_factory(scene.db)
        response = await scene.client.post(
            URL, json=group_body(plan_id=str(plan_id), trail_id=str(trail["_id"]))
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["plan"]["id"] == str(plan_id)
        assert body["plan"]["visibility"] == "private"
        assert "geometry" not in body["plan"]
        assert body["trail"]["id"] == str(trail["_id"])
        assert body["trail"]["slug"] == trail["slug"]

    async def test_plan_of_someone_else_is_not_found(self, scene: Scene) -> None:
        other = await user_factory(scene.db)
        plan_id = await add_plan(scene.db, other["_id"])
        await scene.login_as(await user_factory(scene.db))
        response = await scene.client.post(URL, json=group_body(plan_id=str(plan_id)))
        assert response.status_code == 404
        assert await scene.db[GROUPS].count_documents({}) == 0

    async def test_unknown_or_hidden_trail_is_not_found(self, scene: Scene) -> None:
        await scene.login_as(await user_factory(scene.db))
        hidden = await trail_factory(scene.db, status="hidden")
        for trail_id in (uuid.uuid4(), hidden["_id"]):
            response = await scene.client.post(URL, json=group_body(trail_id=str(trail_id)))
            assert response.status_code == 404
        assert await scene.db[GROUPS].count_documents({}) == 0

    async def test_documents_satisfy_the_validators(self, scene: Scene) -> None:
        await scene.start()
        group = await scene.db[GROUPS].find_one({"_id": uuid.UUID(scene.group_id)})
        assert group is not None
        assert group["member_count"] == 1
        assert group["organizer_id"] == scene.organizer["_id"]


@pytest.mark.usefixtures("db")
class TestInviteAndJoin:
    async def test_full_flow_create_invite_join_rsvp(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.post(f"{scene.url}/invites")
        assert response.status_code == 201
        body = response.json()
        assert body["invite_url"].startswith("http")
        assert "/groups/join?token=" in body["invite_url"]
        expires = datetime.fromisoformat(body["expires_at"])
        assert timedelta(days=6, hours=23) < expires - datetime.now(UTC) <= timedelta(days=7)
        token = body["invite_url"].split("token=")[1]

        guest = await user_factory(scene.db, display_name="Mihai Popescu")
        await scene.act_as(guest)
        joined = await scene.client.post(f"{URL}/join", json={"token": token})
        assert joined.status_code == 200, joined.text
        assert joined.json()["id"] == scene.group_id
        assert [(x["display_name"], x["role"], x["rsvp"]) for x in joined.json()["members"]] == [
            ("Ioana Organizatoarea", "organizer", None),
            ("Mihai Popescu", "member", None),
        ]

        rsvp = await scene.client.post(f"{scene.url}/rsvp", json={"status": "maybe"})
        assert rsvp.status_code == 200
        again = await scene.client.post(f"{scene.url}/rsvp", json={"status": "going"})
        assert again.status_code == 200
        read = (await scene.client.get(scene.url)).json()
        assert [x["rsvp"] for x in read["members"]] == [None, "going"]

        await scene.act_as(scene.organizer)
        seen = (await scene.client.get(scene.url)).json()
        assert [x["rsvp"] for x in seen["members"]] == [None, "going"]

    async def test_token_is_stored_only_as_a_hash(self, scene: Scene) -> None:
        await scene.start()
        token = await scene.invite_token()
        stored = await scene.db[GROUP_INVITES].find_one({"group_id": uuid.UUID(scene.group_id)})
        assert stored is not None
        assert stored["token_hash"] == service.token_hash(token)
        assert token not in str(stored)

    async def test_members_see_only_display_names_of_the_others(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member(display_name="Mihai Popescu")
        await scene.act_as(member)
        body = (await scene.client.get(scene.url)).json()
        for person in body["members"]:
            assert set(person) == {"user_id", "display_name", "role", "rsvp"}
        assert "email" not in str(body)

    async def test_joining_twice_keeps_one_membership(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        token = await scene.invite_token()
        await scene.act_as(member)
        response = await scene.client.post(f"{URL}/join", json={"token": token})
        assert response.status_code == 200
        gid = uuid.UUID(scene.group_id)
        assert await scene.db[GROUP_MEMBERS].count_documents({"group_id": gid}) == 2
        group = await scene.db[GROUPS].find_one({"_id": gid})
        assert group is not None and group["member_count"] == 2

    async def test_expired_invite_is_410(self, scene: Scene) -> None:
        await scene.start()
        token = await scene.invite_token()
        await scene.db[GROUP_INVITES].update_many(
            {}, {"$set": {"expires_at": datetime.now(UTC) - timedelta(seconds=1)}}
        )
        guest = await user_factory(scene.db)
        await scene.act_as(guest)
        response = await scene.client.post(f"{URL}/join", json={"token": token})
        assert response.status_code == 410
        assert error(response)["code"] == "invite_expired"
        assert await scene.db[GROUP_MEMBERS].count_documents({"user_id": guest["_id"]}) == 0

    async def test_unknown_token_is_404(self, scene: Scene) -> None:
        await scene.start()
        await scene.act_as(await user_factory(scene.db))
        response = await scene.client.post(f"{URL}/join", json={"token": "nu-exista"})
        assert response.status_code == 404
        assert error(response)["code"] == "not_found"

    async def test_group_full_at_50_members(self, scene: Scene) -> None:
        await scene.start()
        token = await scene.invite_token()
        gid = uuid.UUID(scene.group_id)
        await scene.db[GROUPS].update_one({"_id": gid}, {"$set": {"member_count": MAX_MEMBERS - 1}})

        last = await user_factory(scene.db)
        await scene.act_as(last)
        ok = await scene.client.post(f"{URL}/join", json={"token": token})
        assert ok.status_code == 200

        late = await user_factory(scene.db)
        await scene.act_as(late)
        full = await scene.client.post(f"{URL}/join", json={"token": token})
        assert full.status_code == 422
        assert error(full)["code"] == "group_full"
        assert await scene.db[GROUP_MEMBERS].count_documents({"user_id": late["_id"]}) == 0
        group = await scene.db[GROUPS].find_one({"_id": gid})
        assert group is not None and group["member_count"] == MAX_MEMBERS

    async def test_a_place_frees_up_when_someone_leaves(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        gid = uuid.UUID(scene.group_id)
        await scene.db[GROUPS].update_one({"_id": gid}, {"$set": {"member_count": MAX_MEMBERS}})
        await scene.act_as(member)
        left = await scene.client.delete(f"{scene.url}/members/{member['_id']}")
        assert left.status_code == 204
        group = await scene.db[GROUPS].find_one({"_id": gid})
        assert group is not None and group["member_count"] == MAX_MEMBERS - 1

    async def test_invalid_rsvp_is_422(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.post(f"{scene.url}/rsvp", json={"status": "poate"})
        assert response.status_code == 422


@pytest.mark.usefixtures("db")
class TestPlanVisibility:
    async def test_members_see_a_private_plan_only_through_the_group(self, scene: Scene) -> None:
        organizer = await user_factory(scene.db, display_name="Ioana Organizatoarea")
        await scene.login_as(organizer)
        plan_id = await add_plan(scene.db, organizer["_id"], "Plan doar al meu")
        scene.organizer = organizer
        created = await scene.client.post(URL, json=group_body(plan_id=str(plan_id)))
        scene.group_id = created.json()["id"]
        member = await scene.new_member()
        await scene.act_as(member)

        via_group = await scene.client.get(scene.url)
        assert via_group.json()["plan"]["name"] == "Plan doar al meu"
        direct = await scene.client.get(f"/api/v1/plans/{plan_id}")
        assert direct.status_code == 404

    async def test_a_deleted_plan_leaves_the_group_without_a_plan(self, scene: Scene) -> None:
        organizer = await user_factory(scene.db)
        await scene.login_as(organizer)
        plan_id = await add_plan(scene.db, organizer["_id"])
        scene.organizer = organizer
        created = await scene.client.post(URL, json=group_body(plan_id=str(plan_id)))
        scene.group_id = created.json()["id"]
        await scene.client.delete(f"/api/v1/plans/{plan_id}")
        assert (await scene.client.get(scene.url)).json()["plan"] is None


@pytest.mark.usefixtures("db")
class TestMembers:
    async def test_organizer_removes_a_member(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        await scene.act_as(scene.organizer)
        response = await scene.client.delete(f"{scene.url}/members/{member['_id']}")
        assert response.status_code == 204
        group = await scene.db[GROUPS].find_one({"_id": uuid.UUID(scene.group_id)})
        assert group is not None and group["member_count"] == 1
        await scene.act_as(member)
        assert (await scene.client.get(scene.url)).status_code == 403

    async def test_member_leaves_and_can_rejoin_with_an_invite(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        left = await scene.client.delete(f"{scene.url}/members/{member['_id']}")
        assert left.status_code == 204
        assert (await scene.client.get(scene.url)).status_code == 403
        await scene.join(member)
        assert (await scene.client.get(scene.url)).status_code == 200

    async def test_member_cannot_remove_another_member(self, scene: Scene) -> None:
        await scene.start()
        first = await scene.new_member()
        second = await scene.new_member()
        await scene.act_as(first)
        response = await scene.client.delete(f"{scene.url}/members/{second['_id']}")
        assert response.status_code == 403
        assert error(response)["code"] == "forbidden"

    async def test_organizer_cannot_leave_without_deleting_the_group(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.delete(f"{scene.url}/members/{scene.organizer['_id']}")
        assert response.status_code == 422
        assert error(response)["code"] == "organizer_cannot_leave"

    async def test_removing_someone_who_is_not_in_the_group_is_404(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.delete(f"{scene.url}/members/{uuid.uuid4()}")
        assert response.status_code == 404


@pytest.mark.usefixtures("db")
class TestEditAndList:
    async def test_organizer_edits_the_group(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.patch(
            scene.url,
            json={
                "name": "Spre Omu",
                "start_at": "2026-07-19T05:00:00Z",
                "notes": None,
                "meeting_point": {"lon": 25.45, "lat": 45.44},
            },
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["name"] == "Spre Omu"
        assert body["start_at"] == "2026-07-19T05:00:00Z"
        assert body["notes"] is None
        assert body["meeting_point"] == {"lon": 25.45, "lat": 45.44, "label": None}

    async def test_patch_leaves_unsent_fields_alone_and_rejects_nulls_for_required(
        self, scene: Scene
    ) -> None:
        await scene.start()
        kept = await scene.client.patch(scene.url, json={"notes": "Alt text"})
        assert kept.json()["name"] == "Spre Cabana Caraiman"
        assert kept.json()["meeting_point"]["label"] == "Gara Bușteni"
        for field in ("name", "start_at"):
            response = await scene.client.patch(scene.url, json={field: None})
            assert response.status_code == 422

    async def test_patch_checks_the_plan(self, scene: Scene) -> None:
        await scene.start()
        other = await user_factory(scene.db)
        plan_id = await add_plan(scene.db, other["_id"])
        response = await scene.client.patch(scene.url, json={"plan_id": str(plan_id)})
        assert response.status_code == 404

    async def test_delete_removes_everything_of_the_group(self, scene: Scene) -> None:
        await scene.start()
        await scene.new_member()
        await scene.act_as(scene.organizer)
        put = await scene.client.put(
            f"{scene.url}/checkpoints",
            json={"checkpoints": [{"name": "Poiana", "lon": 25.4, "lat": 45.4}]},
        )
        checkpoint_id = put.json()["checkpoints"][0]["id"]
        await scene.client.post(
            f"{scene.url}/roll-calls",
            json={"checkpoint_id": checkpoint_id, "taken_at": "2026-07-18T08:00:00Z"},
        )
        response = await scene.client.delete(scene.url)
        assert response.status_code == 204
        for collection in (
            GROUPS,
            GROUP_MEMBERS,
            GROUP_INVITES,
            GROUP_CHECKPOINTS,
            GROUP_ROLL_CALLS,
        ):
            assert await scene.db[collection].count_documents({}) == 0, collection
        assert (await scene.client.get(scene.url)).status_code == 404

    async def test_list_has_only_my_groups_latest_first_with_paging(self, scene: Scene) -> None:
        await scene.start(name="Prima", start_at="2026-07-01T05:00:00Z")
        me = scene.organizer
        for name, start in (
            ("A doua", "2026-07-02T05:00:00Z"),
            ("A treia", "2026-07-03T05:00:00Z"),
        ):
            assert (
                await scene.client.post(URL, json=group_body(name=name, start_at=start))
            ).status_code == 201
        stranger = await user_factory(scene.db)
        await scene.act_as(stranger)
        await scene.client.post(URL, json=group_body(name="A altcuiva"))
        await scene.act_as(me)

        first = (await scene.client.get(URL, params={"limit": 2})).json()
        assert [g["name"] for g in first["items"]] == ["A treia", "A doua"]
        assert first["next_cursor"]
        second = (
            await scene.client.get(URL, params={"limit": 2, "cursor": first["next_cursor"]})
        ).json()
        assert [g["name"] for g in second["items"]] == ["Prima"]
        assert second["next_cursor"] is None

    async def test_list_includes_groups_joined_as_a_member(self, scene: Scene) -> None:
        await scene.start()
        member = await scene.new_member()
        await scene.act_as(member)
        items = (await scene.client.get(URL)).json()["items"]
        assert [g["id"] for g in items] == [scene.group_id]
        assert len(items[0]["members"]) == 2

    async def test_bad_cursor_is_422(self, scene: Scene) -> None:
        await scene.start()
        response = await scene.client.get(URL, params={"cursor": "nu-e-cursor"})
        assert response.status_code == 422


@pytest.mark.usefixtures("db")
class TestCheckpoints:
    POINTS = [
        {"name": "Poiana Izvoarelor", "lon": 25.45, "lat": 45.40},
        {"name": "Cabana Caraiman", "lon": 25.4555, "lat": 45.42},
    ]

    async def test_organizer_sets_ordered_checkpoints_and_members_read_them(
        self, scene: Scene
    ) -> None:
        await scene.start()
        response = await scene.client.put(
            f"{scene.url}/checkpoints", json={"checkpoints": self.POINTS}
        )
        assert response.status_code == 200, response.text
        checkpoints = response.json()["checkpoints"]
        assert [(c["name"], c["order"]) for c in checkpoints] == [
            ("Poiana Izvoarelor", 0),
            ("Cabana Caraiman", 1),
        ]
        assert checkpoints[1]["lon"] == 25.4555 and checkpoints[1]["lat"] == 45.42
        assert all(uuid.UUID(c["id"]) for c in checkpoints)

        member = await scene.new_member()
        await scene.act_as(member)
        seen = (await scene.client.get(scene.url)).json()["checkpoints"]
        assert [c["name"] for c in seen] == ["Poiana Izvoarelor", "Cabana Caraiman"]

    async def test_put_replaces_the_list(self, scene: Scene) -> None:
        await scene.start()
        await scene.client.put(f"{scene.url}/checkpoints", json={"checkpoints": self.POINTS})
        replaced = await scene.client.put(
            f"{scene.url}/checkpoints", json={"checkpoints": [self.POINTS[1]]}
        )
        assert [c["name"] for c in replaced.json()["checkpoints"]] == ["Cabana Caraiman"]
        cleared = await scene.client.put(f"{scene.url}/checkpoints", json={"checkpoints": []})
        assert cleared.json()["checkpoints"] == []
        assert await scene.db[GROUP_CHECKPOINTS].count_documents({}) == 0

    async def test_at_most_20(self, scene: Scene) -> None:
        await scene.start()
        many = [{"name": f"Punct {i}", "lon": 25.4, "lat": 45.4} for i in range(21)]
        too_many = await scene.client.put(f"{scene.url}/checkpoints", json={"checkpoints": many})
        assert too_many.status_code == 422
        enough = await scene.client.put(f"{scene.url}/checkpoints", json={"checkpoints": many[:20]})
        assert enough.status_code == 200
        assert len(enough.json()["checkpoints"]) == 20

    async def test_invalid_checkpoints_are_422_and_change_nothing(self, scene: Scene) -> None:
        await scene.start()
        await scene.client.put(f"{scene.url}/checkpoints", json={"checkpoints": self.POINTS})
        for bad in (
            {"name": "", "lon": 25, "lat": 45},
            {"name": "x", "lon": 181, "lat": 45},
            {"name": "x"},
        ):
            response = await scene.client.put(
                f"{scene.url}/checkpoints", json={"checkpoints": [bad]}
            )
            assert response.status_code == 422
        assert await scene.db[GROUP_CHECKPOINTS].count_documents({}) == 2


@pytest.mark.usefixtures("db")
class TestRollCalls:
    async def _setup(self, scene: Scene) -> tuple[str, Any, Any]:
        await scene.start()
        present = await scene.new_member(display_name="Mihai Popescu")
        absent = await scene.new_member(display_name="Elena Ionescu")
        await scene.act_as(scene.organizer)
        put = await scene.client.put(
            f"{scene.url}/checkpoints", json={"checkpoints": TestCheckpoints.POINTS}
        )
        return put.json()["checkpoints"][0]["id"], present, absent

    async def test_roll_call_is_saved_with_present_and_absent(self, scene: Scene) -> None:
        checkpoint_id, present, absent = await self._setup(scene)
        body = {
            "checkpoint_id": checkpoint_id,
            "taken_at": "2026-07-18T08:30:00+03:00",
            "present_user_ids": [str(scene.organizer["_id"]), str(present["_id"])],
            "absent_user_ids": [str(absent["_id"])],
        }
        response = await scene.client.post(f"{scene.url}/roll-calls", json=body)
        assert response.status_code == 201, response.text
        out = response.json()
        assert out["checkpoint_id"] == checkpoint_id
        assert out["taken_at"] == "2026-07-18T05:30:00Z"
        assert out["present_user_ids"] == body["present_user_ids"]
        assert out["absent_user_ids"] == body["absent_user_ids"]

        saved = await scene.db[GROUP_ROLL_CALLS].find_one({"_id": uuid.UUID(out["id"])})
        assert saved is not None
        assert saved["group_id"] == uuid.UUID(scene.group_id)
        assert saved["taken_by"] == scene.organizer["_id"]
        assert saved["checkpoint_name"] == "Poiana Izvoarelor"
        assert saved["present_user_ids"] == [scene.organizer["_id"], present["_id"]]
        assert saved["absent_user_ids"] == [absent["_id"]]

    async def test_people_in_neither_list_are_not_marked_absent(self, scene: Scene) -> None:
        checkpoint_id, present, _ = await self._setup(scene)
        response = await scene.client.post(
            f"{scene.url}/roll-calls",
            json={
                "checkpoint_id": checkpoint_id,
                "taken_at": "2026-07-18T08:30:00Z",
                "present_user_ids": [str(present["_id"])],
            },
        )
        assert response.status_code == 201
        assert response.json()["absent_user_ids"] == []

    async def test_a_guide_can_take_the_roll_call_but_a_plain_member_cannot(
        self, scene: Scene
    ) -> None:
        checkpoint_id, present, absent = await self._setup(scene)
        body = {"checkpoint_id": checkpoint_id, "taken_at": "2026-07-18T08:30:00Z"}
        await scene.act_as(present)
        denied = await scene.client.post(f"{scene.url}/roll-calls", json=body)
        assert denied.status_code == 403
        assert error(denied)["code"] == "forbidden"

        await scene.db[GROUP_MEMBERS].update_one(
            {"user_id": present["_id"]}, {"$set": {"role": "guide"}}
        )
        allowed = await scene.client.post(f"{scene.url}/roll-calls", json=body)
        assert allowed.status_code == 201
        listed = (await scene.client.get(scene.url)).json()["members"]
        assert [x["role"] for x in listed] == ["organizer", "guide", "member"]

    async def test_unknown_checkpoint_is_404(self, scene: Scene) -> None:
        await self._setup(scene)
        response = await scene.client.post(
            f"{scene.url}/roll-calls",
            json={"checkpoint_id": str(uuid.uuid4()), "taken_at": "2026-07-18T08:30:00Z"},
        )
        assert response.status_code == 404

    async def test_a_checkpoint_of_another_group_is_404(self, scene: Scene) -> None:
        await self._setup(scene)
        other = await scene.client.post(URL, json=group_body(name="Alt grup"))
        other_url = f"{URL}/{other.json()['id']}"
        put = await scene.client.put(
            f"{other_url}/checkpoints", json={"checkpoints": TestCheckpoints.POINTS[:1]}
        )
        foreign = put.json()["checkpoints"][0]["id"]
        response = await scene.client.post(
            f"{scene.url}/roll-calls",
            json={"checkpoint_id": foreign, "taken_at": "2026-07-18T08:30:00Z"},
        )
        assert response.status_code == 404

    async def test_ids_must_be_members_and_in_one_list_only(self, scene: Scene) -> None:
        checkpoint_id, present, _ = await self._setup(scene)
        outsider = await user_factory(scene.db)
        await scene.act_as(scene.organizer)
        base = {"checkpoint_id": checkpoint_id, "taken_at": "2026-07-18T08:30:00Z"}
        for extra in (
            {"present_user_ids": [str(outsider["_id"])]},
            {"absent_user_ids": [str(outsider["_id"])]},
            {"present_user_ids": [str(present["_id"])], "absent_user_ids": [str(present["_id"])]},
            {"present_user_ids": [str(present["_id"])] * 2},
        ):
            response = await scene.client.post(f"{scene.url}/roll-calls", json={**base, **extra})
            assert response.status_code == 422, extra
            assert error(response)["code"] == "validation_error"
        assert await scene.db[GROUP_ROLL_CALLS].count_documents({}) == 0


@pytest.mark.usefixtures("db")
class TestValidators:
    async def test_the_database_refuses_more_than_50_members(self, scene: Scene) -> None:
        await scene.start()
        with pytest.raises(WriteError):
            await scene.db[GROUPS].update_one(
                {"_id": uuid.UUID(scene.group_id)}, {"$set": {"member_count": MAX_MEMBERS + 1}}
            )

    async def test_the_database_refuses_an_unknown_role_and_rsvp(self, scene: Scene) -> None:
        await scene.start()
        for change in ({"role": "admin"}, {"rsvp": "poate"}):
            with pytest.raises(WriteError):
                await scene.db[GROUP_MEMBERS].update_one(
                    {"user_id": scene.organizer["_id"]}, {"$set": change}
                )

    async def test_invite_tokens_are_unique(self, scene: Scene) -> None:
        await scene.start()
        await scene.invite_token()
        doc = await scene.db[GROUP_INVITES].find_one({})
        assert doc is not None
        with pytest.raises(DuplicateKeyError):
            await scene.db[GROUP_INVITES].insert_one({**doc, "_id": uuid.uuid4()})

    async def test_the_same_user_cannot_be_twice_in_a_group(self, scene: Scene) -> None:
        await scene.start()
        doc = await scene.db[GROUP_MEMBERS].find_one({})
        assert doc is not None
        with pytest.raises(DuplicateKeyError):
            await scene.db[GROUP_MEMBERS].insert_one({**doc, "_id": uuid.uuid4()})
