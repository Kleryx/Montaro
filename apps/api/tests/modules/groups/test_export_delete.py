"""Personal data export and account deletion of groups."""

import uuid
from typing import Any

import pytest
from factories import user_factory
from montaro_api.core import mail
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.groups.delete import delete_user_data
from montaro_api.modules.groups.export import export_user_data
from montaro_api.modules.groups.schema import (
    GROUP_CHECKPOINTS,
    GROUP_INVITES,
    GROUP_MEMBERS,
    GROUP_ROLL_CALLS,
    GROUPS,
)

from .conftest import URL, Scene, group_body

pytestmark = pytest.mark.usefixtures("db")


async def populated(scene: Scene) -> tuple[Any, Any, Any]:
    """A group with two members, a checkpoint and a roll call: organizer, present, absent."""
    await scene.start()
    present = await scene.new_member(
        display_name="Mihai Popescu", locale="ro", email="mihai@exemplu.ro"
    )
    absent = await scene.new_member(
        display_name="Elena Ionescu", locale="en", email="elena@exemplu.ro"
    )
    await scene.act_as(scene.organizer)
    put = await scene.client.put(
        f"{scene.url}/checkpoints",
        json={"checkpoints": [{"name": "Poiana Izvoarelor", "lon": 25.45, "lat": 45.40}]},
    )
    await scene.client.post(
        f"{scene.url}/roll-calls",
        json={
            "checkpoint_id": put.json()["checkpoints"][0]["id"],
            "taken_at": "2026-07-18T08:30:00Z",
            "present_user_ids": [str(present["_id"])],
            "absent_user_ids": [str(absent["_id"])],
        },
    )
    return scene.organizer, present, absent


async def test_export_of_an_organizer_has_members_checkpoints_and_roll_calls(scene: Scene) -> None:
    organizer, _, _ = await populated(scene)
    data = await export_user_data(scene.db, organizer["_id"])
    assert data["memberships"] == []
    (group,) = data["organized_groups"]
    assert group["id"] == scene.group_id
    assert group["name"] == "Spre Cabana Caraiman"
    assert group["start_at"] == "2026-07-18T03:00:00Z"
    assert group["meeting_point"]["label"] == "Gara Bușteni"
    assert [x["display_name"] for x in group["members"]] == [
        "Ioana Organizatoarea",
        "Mihai Popescu",
        "Elena Ionescu",
    ]
    assert [c["name"] for c in group["checkpoints"]] == ["Poiana Izvoarelor"]
    (call,) = group["roll_calls"]
    assert call["taken_at"] == "2026-07-18T08:30:00Z"
    assert call["checkpoint_name"] == "Poiana Izvoarelor"
    assert [p["display_name"] for p in call["present"]] == ["Mihai Popescu"]
    assert [p["display_name"] for p in call["absent"]] == ["Elena Ionescu"]
    assert "email" not in str(data)


async def test_export_of_a_member_has_only_their_own_place(scene: Scene) -> None:
    _, present, _ = await populated(scene)
    data = await export_user_data(scene.db, present["_id"])
    assert data["organized_groups"] == []
    (membership,) = data["memberships"]
    assert membership["group_id"] == scene.group_id
    assert membership["group_name"] == "Spre Cabana Caraiman"
    assert membership["role"] == "member"
    assert membership["rsvp"] is None
    assert "roll" not in str(data) and "Elena" not in str(data)


async def test_export_of_someone_with_no_groups_is_empty(db: Database) -> None:
    user = await user_factory(db)
    assert await export_user_data(db, user["_id"]) == {"organized_groups": [], "memberships": []}


async def test_deleting_the_organizer_deletes_the_group_and_mails_the_members(
    scene: Scene, outbox: list[OutgoingEmail]
) -> None:
    organizer, _, _ = await populated(scene)
    other = await scene.client.post(URL, json=group_body(name="Alt grup"))
    assert other.status_code == 201

    await delete_user_data(scene.db, organizer["_id"])

    for collection in (GROUPS, GROUP_MEMBERS, GROUP_INVITES, GROUP_CHECKPOINTS, GROUP_ROLL_CALLS):
        assert await scene.db[collection].count_documents({}) == 0, collection
    by_address = {message.to: message for message in outbox}
    assert organizer["email"] not in by_address
    ro, en = by_address["mihai@exemplu.ro"], by_address["elena@exemplu.ro"]
    assert "Spre Cabana Caraiman" in ro.html and "Spre Cabana Caraiman" in ro.text
    assert ro.subject == "Un grup din care făceai parte a fost șters"
    assert "Spre Cabana Caraiman" in en.html
    assert en.subject == "A group you were in has been deleted"
    # The second group had nobody else, so it sends nothing.
    assert len(outbox) == 2


async def test_deleting_a_member_removes_them_from_the_groups_of_others(scene: Scene) -> None:
    _, present, _ = await populated(scene)
    await delete_user_data(scene.db, present["_id"])
    gid = uuid.UUID(scene.group_id)
    assert await scene.db[GROUP_MEMBERS].count_documents({"user_id": present["_id"]}) == 0
    assert await scene.db[GROUP_MEMBERS].count_documents({"group_id": gid}) == 2
    group = await scene.db[GROUPS].find_one({"_id": gid})
    assert group is not None and group["member_count"] == 2


async def test_a_failed_e_mail_does_not_stop_the_deletion(scene: Scene) -> None:
    class Failing:
        async def send(self, message: OutgoingEmail) -> None:
            raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    organizer, _, _ = await populated(scene)
    previous = mail.set_transport(Failing())
    try:
        await delete_user_data(scene.db, organizer["_id"])
    finally:
        mail.set_transport(previous)
    assert await scene.db[GROUPS].count_documents({}) == 0
    assert await scene.db[GROUP_MEMBERS].count_documents({}) == 0


async def test_users_already_deleted_get_no_e_mail(
    scene: Scene, outbox: list[OutgoingEmail]
) -> None:
    organizer, present, _ = await populated(scene)
    await scene.db[m.USERS].update_one({"_id": present["_id"]}, {"$set": {"deleted_at": m.now()}})
    await delete_user_data(scene.db, organizer["_id"])
    assert [message.to for message in outbox] == ["elena@exemplu.ro"]
