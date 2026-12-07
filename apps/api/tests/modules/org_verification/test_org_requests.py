"""Organization verification: requests, one pending per user, approval per type, rejection
with the note e-mailed, audit, admin access, export and delete."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from factories import area_factory, poi_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail, set_transport
from montaro_api.modules.org_verification.delete import delete_user_data
from montaro_api.modules.org_verification.export import export_user_data
from montaro_api.modules.org_verification.schema import ORG_REQUESTS

LoginAs = Any
MINE = "/api/v1/me/organization-requests"
ADMIN = "/api/v1/admin/organization-requests"


def error(response: Any) -> tuple[int, str]:
    return response.status_code, str(response.json()["error"]["code"])


async def applicant(db: Database, **fields: Any) -> Document:
    return await user_factory(db, email_verified_at=datetime.now(UTC), **fields)


async def submit(
    client: AsyncClient, login_as: LoginAs, user: Document, **body: Any
) -> dict[str, Any]:
    await login_as(user)
    payload = {"org_type": "guide", "org_name": "Asociația Exemplu", **body}
    response = await client.post(MINE, json=payload)
    assert response.status_code == 201, response.text
    out: dict[str, Any] = response.json()
    return out


async def as_admin(db: Database, login_as: LoginAs) -> Document:
    admin = await user_factory(db, email="admin@exemplu.ro", display_name="Admin")
    await login_as(admin, roles=["admin"])
    return admin


async def roles(db: Database, user_id: uuid.UUID) -> list[tuple[str, str | None, Any]]:
    return [
        (r["role"], r["scope_type"], r["scope_id"])
        async for r in db[m.USER_ROLES].find({"user_id": user_id})
    ]


@pytest.mark.parametrize(
    ("org_type", "scope_kind", "role"),
    [
        ("park_admin", "area", "park_admin"),
        ("hut_keeper", "poi", "hut_keeper"),
        ("guide", None, "guide"),
        ("salvamont", "area", "editor"),
        ("club", "area", "editor"),
    ],
)
async def test_approval_grants_role_with_scope(
    db: Database,
    client: AsyncClient,
    login_as: LoginAs,
    outbox: list[OutgoingEmail],
    org_type: str,
    scope_kind: str | None,
    role: str,
) -> None:
    user = await applicant(db)
    scope_id = None
    body: dict[str, Any] = {"org_type": org_type}
    if scope_kind == "area":
        scope_id = (await area_factory(db))["_id"]
    elif scope_kind == "poi":
        scope_id = (await poi_factory(db, category="alpine_hut", name="Cabana Exemplu"))["_id"]
    if scope_id is not None:
        body |= {"scope_type": scope_kind, "scope_id": str(scope_id)}
    created = await submit(client, login_as, user, **body)
    assert created["status"] == "pending"
    assert await roles(db, user["_id"]) == []  # nothing is granted before a decision

    admin = await as_admin(db, login_as)
    response = await client.post(f"{ADMIN}/{created['id']}/approve")
    assert response.status_code == 200, response.text
    out = response.json()
    assert out["status"] == "approved"
    assert out["notified"] is True
    assert out["decided_by"] == str(admin["_id"])
    assert await roles(db, user["_id"]) == [(role, scope_kind, scope_id)]
    assert [e.to for e in outbox] == [user["email"]]
    assert "aprobată" in outbox[0].subject


async def test_second_pending_request_conflicts(
    db: Database, client: AsyncClient, login_as: LoginAs
) -> None:
    user = await applicant(db)
    await submit(client, login_as, user)
    response = await client.post(MINE, json={"org_type": "guide", "org_name": "Alta"})
    assert error(response) == (409, "pending_request_exists")
    listed = (await client.get(MINE)).json()["items"]
    assert len(listed) == 1


async def test_new_request_allowed_after_decision(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    user = await applicant(db)
    first = await submit(client, login_as, user)
    await as_admin(db, login_as)
    await client.post(f"{ADMIN}/{first['id']}/reject", json={"note": "Lipsește dovada."})
    second = await submit(client, login_as, user)
    statuses = [r["status"] for r in (await client.get(MINE)).json()["items"]]
    assert statuses == ["pending", "rejected"]
    assert second["id"] != first["id"]


async def test_reject_emails_the_note_in_user_language(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    user = await applicant(db, locale="en")
    created = await submit(client, login_as, user)
    await as_admin(db, login_as)
    note = "Please send the guide certificate."
    response = await client.post(f"{ADMIN}/{created['id']}/reject", json={"note": note})
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "rejected"
    assert response.json()["note"] == note
    assert await roles(db, user["_id"]) == []
    [mail] = outbox
    assert mail.to == user["email"]
    assert mail.subject == "Your Montaro verification request was rejected"
    assert note in mail.text and note in mail.html


async def test_reject_requires_note(db: Database, client: AsyncClient, login_as: LoginAs) -> None:
    created = await submit(client, login_as, await applicant(db))
    await as_admin(db, login_as)
    response = await client.post(f"{ADMIN}/{created['id']}/reject", json={"note": "  "})
    assert response.status_code == 422


async def test_decisions_are_audited(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    area = await area_factory(db)
    one = await submit(
        client, login_as, await applicant(db),
        org_type="salvamont", scope_type="area", scope_id=str(area["_id"]),
    )  # fmt: skip
    two = await submit(client, login_as, await applicant(db))
    admin = await as_admin(db, login_as)
    await client.post(f"{ADMIN}/{one['id']}/approve")
    await client.post(f"{ADMIN}/{two['id']}/reject", json={"note": "Nu am putut verifica."})
    entries = [
        e
        async for e in db[m.AUDIT_LOG]
        .find({"action": {"$regex": "^org_requests\\."}})
        .sort("created_at", 1)
    ]
    assert [(e["action"], e["target_id"], e["actor_id"]) for e in entries] == [
        ("org_requests.approve", one["id"], admin["_id"]),
        ("org_requests.reject", two["id"], admin["_id"]),
    ]
    assert entries[0]["before"]["status"] == "pending"
    assert entries[0]["after"]["granted"] == {
        "role": "editor",
        "scope": {"type": "area", "id": str(area["_id"])},
    }
    assert entries[1]["after"]["note"] == "Nu am putut verifica."


async def test_cannot_decide_twice(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    created = await submit(client, login_as, await applicant(db))
    await as_admin(db, login_as)
    assert (await client.post(f"{ADMIN}/{created['id']}/approve")).status_code == 200
    again = await client.post(f"{ADMIN}/{created['id']}/reject", json={"note": "x"})
    assert error(again) == (409, "request_already_decided")
    missing = await client.post(f"{ADMIN}/{uuid.uuid4()}/approve")
    assert error(missing) == (404, "not_found")


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"org_type": "park_admin"}, "scope_type"),
        ({"org_type": "hut_keeper", "scope_type": "area"}, "scope_type"),
        ({"org_type": "club", "scope_type": "area"}, "scope_id"),
        (
            {"org_type": "salvamont", "scope_type": "area", "scope_id": str(uuid.uuid4())},
            "scope_id",
        ),
        ({"org_type": "guide", "scope_type": "area"}, "scope_type"),
    ],
)
async def test_scope_must_match_type(
    db: Database, client: AsyncClient, login_as: LoginAs, body: dict[str, Any], field: str
) -> None:
    await login_as(await applicant(db))
    response = await client.post(MINE, json={"org_name": "Exemplu", **body})
    assert error(response) == (422, "validation_error")
    assert response.json()["error"]["details"]["fields"][0]["field"] == field


async def test_message_limit_and_unverified_email(
    db: Database, client: AsyncClient, login_as: LoginAs
) -> None:
    await login_as(await applicant(db))
    too_long = await client.post(
        MINE, json={"org_type": "guide", "org_name": "Exemplu", "message": "a" * 1001}
    )
    assert too_long.status_code == 422
    await login_as(await user_factory(db))
    unverified = await client.post(MINE, json={"org_type": "guide", "org_name": "Exemplu"})
    assert error(unverified) == (403, "email_not_verified")


async def test_admin_only(db: Database, client: AsyncClient, login_as: LoginAs) -> None:
    created = await submit(client, login_as, await applicant(db))
    assert (await client.get(ADMIN)).status_code == 403
    assert (await client.post(f"{ADMIN}/{created['id']}/approve")).status_code == 403
    response = await client.post(f"{ADMIN}/{created['id']}/reject", json={"note": "x"})
    assert response.status_code == 403


async def test_admin_queue_filters_and_pages(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    users = [await applicant(db, display_name=f"U{i}") for i in range(3)]
    made = [await submit(client, login_as, u) for u in users]
    await as_admin(db, login_as)
    await client.post(f"{ADMIN}/{made[1]['id']}/reject", json={"note": "Nu."})
    pending = (await client.get(ADMIN, params={"status": "pending"})).json()
    assert [r["id"] for r in pending["items"]] == [made[0]["id"], made[2]["id"]]
    assert pending["items"][0]["user"]["email"] == users[0]["email"]
    first = (await client.get(ADMIN, params={"limit": 2})).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    rest = (await client.get(ADMIN, params={"limit": 2, "cursor": first["next_cursor"]})).json()
    assert [r["id"] for r in first["items"] + rest["items"]] == [r["id"] for r in made]
    assert rest["next_cursor"] is None


class _Broken:
    async def send(self, message: OutgoingEmail) -> None:
        raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")


async def test_failed_email_is_reported(
    db: Database, client: AsyncClient, login_as: LoginAs
) -> None:
    created = await submit(client, login_as, await applicant(db))
    await as_admin(db, login_as)
    previous = set_transport(_Broken())
    try:
        response = await client.post(f"{ADMIN}/{created['id']}/approve")
    finally:
        set_transport(previous)
    assert response.status_code == 200
    assert response.json()["notified"] is False


async def test_export_and_delete(
    db: Database, client: AsyncClient, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    user = await applicant(db)
    created = await submit(client, login_as, user, message="Ghid din 2015.")
    admin = await as_admin(db, login_as)
    await client.post(f"{ADMIN}/{created['id']}/reject", json={"note": "Nu."})
    exported = await export_user_data(db, user["_id"])
    [row] = exported["organization_requests"]
    assert row["message"] == "Ghid din 2015." and row["status"] == "rejected"

    await delete_user_data(db, admin["_id"])
    stored = await db[ORG_REQUESTS].find_one({"_id": uuid.UUID(created["id"])})
    assert stored is not None and stored["decided_by"] is None
    await delete_user_data(db, user["_id"])
    assert await db[ORG_REQUESTS].count_documents({}) == 0
