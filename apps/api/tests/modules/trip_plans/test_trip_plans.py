"""Create, accept or decline by the contact, check in, extend, cancel, list, export, delete."""

import hashlib
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from factories import trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail, render_email
from montaro_api.modules.trip_plans import service
from montaro_api.modules.trip_plans.delete import delete_user_data
from montaro_api.modules.trip_plans.export import export_user_data
from montaro_api.modules.trip_plans.schema import TRIP_PLANS
from montaro_api.modules.trip_plans.schemas import TripPlanCreate

from .conftest import PUBLIC, TRIPS, LoginAs, body, create, iso, login, saved_plan, token_from

Outbox = list[OutgoingEmail]


async def test_requires_login(client: AsyncClient, db: Database) -> None:
    assert (await client.post(TRIPS, json=body())).status_code == 401
    assert (await client.get(TRIPS)).status_code == 401
    some = uuid.uuid4()
    for action in ("check-in", "cancel"):
        assert (await client.post(f"{TRIPS}/{some}/{action}")).status_code == 401
    assert (await client.post(f"{TRIPS}/{some}/extend", json={})).status_code == 401


async def test_create_is_pending_and_mails_the_contact(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    user = await login(db, login_as, display_name="Ana Pop")
    trail = await trail_factory(db, name="Bușteni – Cabana Caraiman", slug="busteni-caraiman")
    payload = body(trail["_id"])
    created = await create(client, payload)
    assert created == {"id": created["id"], "status": "pending_contact_confirmation"}

    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(created["id"])})
    assert stored is not None
    assert stored["user_id"] == user["_id"]
    assert stored["status"] == "pending_contact_confirmation"
    assert stored["contact"] == {"name": "Mihai Ionescu", "email": "mihai@exemplu.ro"}

    assert len(outbox) == 1
    mail = outbox[0]
    assert mail.to == "mihai@exemplu.ro"
    for text in (mail.text, mail.html):
        assert "Ana Pop" in text
        assert "Bușteni" in text
        assert "/trails/busteni-caraiman" in text
        assert "/trip-plans/confirm?token=" in text
        assert "/trip-plans/decline?token=" in text
    local = datetime.fromisoformat(payload["start_at"]).astimezone(service.ROMANIA)
    assert f"{local:%d.%m.%Y, %H:%M}" in mail.text
    assert re.search(
        r"Dacă Ana Pop nu confirmă întoarcerea până la .+ \+ 60 de minute, te anunțăm\. "
        r"Montaro nu anunță serviciile de urgență\.",
        mail.text,
    )


async def test_token_is_stored_only_as_a_hash(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    created = await create(client, body(trail["_id"]))
    token = token_from(outbox[0].text)
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(created["id"])})
    assert stored is not None
    assert stored["token_hash"] == hashlib.sha256(token.encode()).digest()
    assert token not in json.dumps(stored, default=str)


async def test_english_mail_for_english_user(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as, locale="en", display_name="Ana Pop")
    trail = await trail_factory(db)
    await create(client, body(trail["_id"]))
    assert "If Ana Pop does not confirm their return by" in outbox[0].text
    assert "Montaro does not notify the emergency services." in outbox[0].text


async def test_create_with_a_saved_plan(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    user = await login(db, login_as)
    plan = await saved_plan(db, user["_id"], name="Spre Caraiman")
    await create(client, body(plan_id=str(plan["_id"])))
    assert "Spre Caraiman" in outbox[0].text
    # A saved plan can be private: no link to it is sent.
    assert "/plans/" not in outbox[0].text


async def test_other_users_plan_and_missing_trail_are_404(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as)
    other = await saved_plan(db, uuid.uuid4())
    assert (await client.post(TRIPS, json=body(plan_id=str(other["_id"])))).status_code == 404
    assert (await client.post(TRIPS, json=body(uuid.uuid4()))).status_code == 404
    assert outbox == []
    assert await db[TRIP_PLANS].count_documents({}) == 0


@pytest.mark.parametrize("both", [True, False])
async def test_exactly_one_of_plan_and_trail(
    client: AsyncClient, db: Database, login_as: LoginAs, both: bool
) -> None:
    user = await login(db, login_as)
    trail = await trail_factory(db)
    plan = await saved_plan(db, user["_id"])
    payload = body(trail["_id"] if both else None, plan_id=str(plan["_id"]) if both else None)
    assert (await client.post(TRIPS, json=payload)).status_code == 422


async def test_time_rules(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    start = datetime.now(UTC) + timedelta(hours=1)

    def at(delta: timedelta) -> dict[str, Any]:
        return body(trail["_id"], start_at=iso(start), expected_return_at=iso(start + delta))

    assert (await client.post(TRIPS, json=at(timedelta(0)))).status_code == 422
    assert (await client.post(TRIPS, json=at(-timedelta(hours=1)))).status_code == 422
    too_long = await client.post(TRIPS, json=at(timedelta(days=7, seconds=1)))
    assert too_long.status_code == 422
    assert too_long.json()["error"]["code"] == "invalid_return_time"
    assert (await client.post(TRIPS, json=at(timedelta(days=7)))).status_code == 201
    past = datetime.now(UTC) - timedelta(days=2)
    in_past = body(trail["_id"], start_at=iso(past), expected_return_at=iso(past + timedelta(1)))
    assert (await client.post(TRIPS, json=in_past)).status_code == 422


@pytest.mark.parametrize(
    "contact",
    [
        {"name": "", "email": "a@exemplu.ro"},
        {"name": "x" * 81, "email": "a@exemplu.ro"},
        {"name": "Mihai", "email": "nu-e-email"},
    ],
)
async def test_contact_validation(
    client: AsyncClient, db: Database, login_as: LoginAs, contact: dict[str, str]
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    assert (await client.post(TRIPS, json=body(trail["_id"], contact=contact))).status_code == 422


async def test_notes_limit(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    assert (await client.post(TRIPS, json=body(trail["_id"], notes="x" * 501))).status_code == 422
    assert (await client.post(TRIPS, json=body(trail["_id"], notes="x" * 500))).status_code == 201


async def test_mail_failure_is_not_reported_as_success(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*args: Any, **kwargs: Any) -> None:
        raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    monkeypatch.setattr(service, "send_email", broken)
    await login(db, login_as)
    trail = await trail_factory(db)
    response = await client.post(TRIPS, json=body(trail["_id"]))
    assert response.status_code == 502
    assert await db[TRIP_PLANS].count_documents({}) == 0


# --- the contact answers -----------------------------------------------------------------------


async def started(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> tuple[str, str]:
    await login(db, login_as, display_name="Ana Pop", email="ana@exemplu.ro")
    trail = await trail_factory(db)
    created = await create(client, body(trail["_id"]))
    return created["id"], token_from(outbox[-1].text)


async def status_of(db: Database, trip_id: str) -> str:
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None
    return str(stored["status"])


async def test_plan_stays_pending_until_the_contact_accepts(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    assert await status_of(db, trip_id) == "pending_contact_confirmation"
    response = await client.post(f"{PUBLIC}/confirm", json={"token": token})
    assert response.status_code == 200
    assert response.json() == {"status": "active"}
    assert await status_of(db, trip_id) == "active"
    # Opening the link twice is harmless.
    assert (await client.post(f"{PUBLIC}/confirm", json={"token": token})).status_code == 200


async def test_public_endpoints_need_no_login(
    client: AsyncClient, db: Database, outbox: Outbox
) -> None:
    user = await user_factory(db)
    trail = await trail_factory(db)
    payload = TripPlanCreate.model_validate(body(trail["_id"]))
    trip = await service.create_trip_plan(db, user, payload)
    token = token_from(outbox[0].text)
    response = await client.post(f"{PUBLIC}/confirm", json={"token": token})
    assert response.status_code == 200
    assert await status_of(db, str(trip["_id"])) == "active"


async def test_decline_marks_it_and_tells_the_user(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    response = await client.post(
        f"{PUBLIC}/decline", json={"token": token_from(outbox[0].text, "decline")}
    )
    assert response.status_code == 200
    assert response.json() == {"status": "contact_declined"}
    assert await status_of(db, trip_id) == "contact_declined"
    assert len(outbox) == 2
    assert outbox[1].to == "ana@exemplu.ro"
    assert "Mihai Ionescu" in outbox[1].text
    assert "mihai@exemplu.ro" in outbox[1].text
    # A repeated click sends no second e-mail.
    assert (await client.post(f"{PUBLIC}/decline", json={"token": token})).status_code == 200
    assert len(outbox) == 2


async def test_declined_plan_cannot_be_accepted_later(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    await client.post(f"{PUBLIC}/decline", json={"token": token})
    response = await client.post(f"{PUBLIC}/confirm", json={"token": token})
    assert response.status_code == 409
    assert await status_of(db, trip_id) == "contact_declined"


async def test_unknown_token_is_404(client: AsyncClient, db: Database) -> None:
    for action in ("confirm", "decline"):
        response = await client.post(f"{PUBLIC}/{action}", json={"token": "nu-exista"})
        assert response.status_code == 404
    assert (await client.post(f"{PUBLIC}/confirm", json={})).status_code == 422


async def test_expired_token_is_410(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None
    just_before = stored["expected_return_at"] + timedelta(hours=24)
    assert await service.confirm(db, token, now=just_before) == "active"

    await db[TRIP_PLANS].update_one(
        {"_id": stored["_id"]},
        {"$set": {"expected_return_at": datetime.now(UTC) - timedelta(hours=24, minutes=1)}},
    )
    for action in ("confirm", "decline"):
        response = await client.post(f"{PUBLIC}/{action}", json={"token": token})
        assert response.status_code == 410
        assert response.json()["error"]["code"] == "token_expired"


async def test_extending_also_extends_the_token(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None
    later = stored["expected_return_at"] + timedelta(hours=24, minutes=1)
    with pytest.raises(AppError) as expired:
        await service.confirm(db, token, now=later)
    assert expired.value.status == 410
    response = await client.post(
        f"{TRIPS}/{trip_id}/extend",
        json={"expected_return_at": iso(stored["expected_return_at"] + timedelta(hours=2))},
    )
    assert response.status_code == 200
    assert await service.confirm(db, token, now=later) == "active"


# --- the user's actions ------------------------------------------------------------------------


async def test_check_in(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    await client.post(f"{PUBLIC}/confirm", json={"token": token})
    response = await client.post(f"{TRIPS}/{trip_id}/check-in")
    assert response.status_code == 200
    assert response.json() == {"status": "completed"}
    assert await status_of(db, trip_id) == "completed"
    assert (await client.post(f"{TRIPS}/{trip_id}/check-in")).status_code == 200
    assert (await client.post(f"{TRIPS}/{trip_id}/cancel")).status_code == 409


async def test_cancel(client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    response = await client.post(f"{TRIPS}/{trip_id}/cancel")
    assert response.status_code == 200
    assert response.json() == {"status": "cancelled"}
    assert (await client.post(f"{PUBLIC}/confirm", json={"token": token})).status_code == 409
    assert (await client.post(f"{TRIPS}/{trip_id}/check-in")).status_code == 409


async def test_extend(client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    await client.post(f"{PUBLIC}/confirm", json={"token": token})
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None
    old = stored["expected_return_at"]
    path = f"{TRIPS}/{trip_id}/extend"
    ok = await client.post(path, json={"expected_return_at": iso(old + timedelta(hours=1))})
    assert ok.status_code == 200
    assert ok.json()["status"] == "active"
    assert datetime.fromisoformat(ok.json()["expected_return_at"]) == old + timedelta(hours=1)
    # Not earlier, and never more than 7 days after the start.
    earlier = await client.post(path, json={"expected_return_at": iso(old)})
    assert earlier.status_code == 422
    start = stored["start_at"]
    over = await client.post(path, json={"expected_return_at": iso(start + timedelta(days=8))})
    assert over.status_code == 422
    assert over.json()["error"]["code"] == "invalid_return_time"
    limit = await client.post(path, json={"expected_return_at": iso(start + timedelta(days=7))})
    assert limit.status_code == 200


async def test_only_the_owner_can_act(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, _ = await started(client, db, login_as, outbox)
    await login(db, login_as)
    for action in ("check-in", "cancel"):
        assert (await client.post(f"{TRIPS}/{trip_id}/{action}")).status_code == 404
    later = iso(datetime.now(UTC) + timedelta(days=1))
    extend = await client.post(f"{TRIPS}/{trip_id}/extend", json={"expected_return_at": later})
    assert extend.status_code == 404
    assert (await client.get(TRIPS)).json() == {"items": []}


async def test_list_mine(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, _ = await started(client, db, login_as, outbox)
    items = (await client.get(TRIPS)).json()["items"]
    assert [i["id"] for i in items] == [trip_id]
    assert set(items[0]) == {
        "id", "plan_id", "trail_id", "start_at", "expected_return_at", "contact", "notes",
        "status", "created_at",
    }  # fmt: skip
    assert items[0]["status"] == "pending_contact_confirmation"
    assert "token" not in json.dumps(items[0])


async def test_live_share_token_must_belong_to_the_user(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    await login(db, login_as)
    trail = await trail_factory(db)
    response = await client.post(
        TRIPS, json=body(trail["_id"], **{"live_share_token": "nu-e-al-meu"})
    )
    assert response.status_code == 404
    assert outbox == []


# --- export, delete, contacts ------------------------------------------------------------------


async def test_export_and_delete(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: Outbox
) -> None:
    trip_id, token = await started(client, db, login_as, outbox)
    stored = await db[TRIP_PLANS].find_one({"_id": uuid.UUID(trip_id)})
    assert stored is not None
    other = await db[TRIP_PLANS].insert_one({**stored, "_id": uuid.uuid4(), "user_id": uuid.uuid4(),
                                             "token_hash": b"x" * 32})  # fmt: skip
    data = await export_user_data(db, stored["user_id"])
    assert [t["id"] for t in data["trip_plans"]] == [trip_id]
    assert data["trip_plans"][0]["contact"]["email"] == "mihai@exemplu.ro"
    assert token not in json.dumps(data)
    assert "token_hash" not in json.dumps(data)
    await delete_user_data(db, stored["user_id"])
    remaining = [t["_id"] async for t in db[TRIP_PLANS].find({})]
    assert remaining == [other.inserted_id]


def test_emergency_numbers_match_the_safety_data_package() -> None:
    source = Path(__file__).resolve().parents[5] / "packages/safety-data/src/contacts.ts"
    text = source.read_text(encoding="utf-8")
    for contact in service.EMERGENCY_CONTACTS:
        assert f"id: '{contact['id']}'" in text
        assert f"phone: '{contact['phone']}'" in text
        assert f"tel: '{contact['tel']}'" in text
    assert len(re.findall(r"^\s+phone: '", text, re.M)) == len(service.EMERGENCY_CONTACTS)


@pytest.mark.parametrize("locale", ["ro", "en"])
def test_templates_render_without_a_database(locale: str) -> None:
    common: dict[str, Any] = {
        "user_name": "Ana Pop", "contact_name": "Mihai", "target_name": "Omu",
        "target_url": None, "start": "s", "return_at": "r", "notes": "",
    }  # fmt: skip
    urls = {"confirm_url": "https://x/c", "decline_url": "https://x/d"}
    emergency = [{"label": "L", "phone": "112", "tel": "tel:112"}]
    contexts = {
        "contact_request": {**common, **urls},
        "contact_declined": {**common, "contact_email": "m@x.ro", "app_url": "https://x"},
        "overdue": {**common, "live_url": None, "emergency": emergency},
    }
    for name, context in contexts.items():
        html, text = render_email("trip_plans", name, locale, context)
        assert "Mihai" in html
        assert "Mihai" in text
