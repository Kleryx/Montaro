"""Account deletion: scheduling, cancelling and the daily job (with test modules as deleters)."""

import uuid
from datetime import timedelta
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.schema import SESSIONS
from montaro_api.modules.auth.service import create_session
from montaro_api.modules.data_deletion import service
from montaro_api.modules.data_deletion.jobs import CRON_JOBS, JOBS, delete_scheduled_accounts
from montaro_api.modules.data_deletion.schema import DELETION_ATTEMPTS
from montaro_api.modules.data_deletion.settings import DeletionSettings

PASSWORD = "oare-cum-merge-vremea-9"  # noqa: S105
ME = "/api/v1/me"
CANCEL = "/api/v1/me/cancel-deletion"
AUTH_ME = "/api/v1/auth/me"
OPS = "ops@exemplu.ro"


@pytest.fixture(autouse=True)
def _services(db: Database, fake_redis: Any) -> None:
    """Every test here needs the database and Redis (the latter is faked)."""


async def account(db: Database, email: str = "ana@exemplu.ro", **fields: Any) -> Document:
    values: dict[str, Any] = {
        "email": email,
        "password_hash": crypto.hash_password(PASSWORD),
        "email_verified_at": m.now(),
        **fields,
    }
    return await user_factory(db, **values)


async def bearer(db: Database, user: Document) -> dict[str, str]:
    token = await create_session(db, user["_id"], "pytest", None)
    return {"Authorization": f"Bearer {token}"}


async def request_deletion(
    client: AsyncClient, headers: dict[str, str], body: dict[str, Any]
) -> Any:
    return await client.request("DELETE", ME, json=body, headers=headers)


async def live_sessions(db: Database, user: Document) -> int:
    return await db[SESSIONS].count_documents({"user_id": user["_id"], "revoked_at": None})


async def schedule_past(db: Database, user: Document, days: int = 1) -> None:
    await db[m.USERS].update_one(
        {"_id": user["_id"]},
        {"$set": {"deletion_scheduled_at": m.now() - timedelta(days=days)}},
    )


class Recorder:
    """A test module's `delete_user_data`: remembers the users it was called for."""

    def __init__(self, fail: bool = False) -> None:
        self.calls: list[uuid.UUID] = []
        self.fail = fail

    async def __call__(self, db: Database, user_id: uuid.UUID) -> None:
        self.calls.append(user_id)
        if self.fail:
            raise RuntimeError("modul indisponibil")


@pytest.fixture
def ops_email(monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(service, "get_deletion_settings", lambda: DeletionSettings(ops_email=OPS))
    return OPS


# --- scheduling ----------------------------------------------------------------------------


async def test_programarea_revoca_sesiunile_si_trimite_e_mailul(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db)
    headers = await bearer(db, user)
    await bearer(db, user)  # a second device
    assert await live_sessions(db, user) == 2

    response = await request_deletion(client, headers, {"password": PASSWORD})

    assert response.status_code == 202
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    when = stored["deletion_scheduled_at"]
    assert response.json() == {"scheduled_deletion_at": service.iso(when)}
    assert timedelta(days=29, hours=23) < when - m.now() <= timedelta(days=30)
    assert await live_sessions(db, user) == 0
    assert (await client.get(AUTH_ME, headers=headers)).status_code == 401
    assert len(outbox) == 1
    message = outbox[0]
    assert message.to == "ana@exemplu.ro"
    assert message.subject == "Contul tău Montaro va fi șters"
    assert when.strftime("%d.%m.%Y") in message.text
    assert "Anulează ștergerea" in message.text
    assert "Anulează ștergerea" in message.html


async def test_e_mailul_in_engleza(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db, locale="en")
    response = await request_deletion(client, await bearer(db, user), {"password": PASSWORD})
    assert response.status_code == 202
    assert outbox[0].subject == "Your Montaro account will be deleted"
    assert "Cancel deletion" in outbox[0].text


async def test_parola_gresita_da_401(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db)
    headers = await bearer(db, user)
    for body in ({"password": "nu-e-parola-buna-1"}, {}, {"confirm_email": "ana@exemplu.ro"}):
        response = await request_deletion(client, headers, body)
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "invalid_credentials"
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert stored.get("deletion_scheduled_at") is None
    assert await live_sessions(db, user) == 1
    assert outbox == []


async def test_fara_autentificare_da_401(client: AsyncClient, db: Database) -> None:
    response = await request_deletion(client, {}, {"password": PASSWORD})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    assert (await client.post(CANCEL)).status_code == 401


async def test_cont_fara_parola_confirma_cu_adresa(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db, email="Ion@Exemplu.ro", password_hash=None)
    headers = await bearer(db, user)
    wrong = await request_deletion(client, headers, {"confirm_email": "altcineva@exemplu.ro"})
    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "invalid_credentials"
    response = await request_deletion(client, headers, {"confirm_email": "ion@exemplu.ro"})
    assert response.status_code == 202
    assert len(outbox) == 1


async def test_a_doua_programare_da_409(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db)
    first = await request_deletion(client, await bearer(db, user), {"password": PASSWORD})
    assert first.status_code == 202
    # Signing in again during the grace period is allowed; asking twice is not.
    second = await request_deletion(client, await bearer(db, user), {"password": PASSWORD})
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "deletion_already_scheduled"
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert service.iso(stored["deletion_scheduled_at"]) == first.json()["scheduled_deletion_at"]
    assert len(outbox) == 1


async def test_e_mailul_esuat_nu_programeaza_stergerea(
    client: AsyncClient, db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*args: Any, **kwargs: Any) -> None:
        raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    monkeypatch.setattr(service, "send_email", broken)
    user = await account(db)
    response = await request_deletion(client, await bearer(db, user), {"password": PASSWORD})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_unavailable"
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert stored["deletion_scheduled_at"] is None
    assert await live_sessions(db, user) == 1


# --- cancelling ----------------------------------------------------------------------------


async def test_anularea_goleste_data_stergerii(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db)
    scheduled = await request_deletion(client, await bearer(db, user), {"password": PASSWORD})
    assert scheduled.status_code == 202

    headers = await bearer(db, user)  # logged in again during the grace period
    me = await client.get(AUTH_ME, headers=headers)
    assert me.json()["deletion_scheduled_at"] == scheduled.json()["scheduled_deletion_at"]

    response = await client.post(CANCEL, headers=headers)
    assert response.status_code == 204
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert stored["deletion_scheduled_at"] is None
    assert (await client.get(AUTH_ME, headers=headers)).json()["deletion_scheduled_at"] is None
    # The job no longer touches the account, and a new request can be made.
    recorder = Recorder()
    assert await service.run_due_deletions(
        db, {"test": recorder}, m.now() + timedelta(days=31)
    ) == {
        "deleted": 0,
        "failed": 0,
    }
    assert recorder.calls == []
    again = await request_deletion(client, headers, {"password": PASSWORD})
    assert again.status_code == 202


# --- the daily job -------------------------------------------------------------------------


async def test_jobul_apeleaza_toate_modulele_si_sterge_utilizatorul(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await account(db)
    keeper = await account(db, email="ion@exemplu.ro")
    later = await account(db, email="maria@exemplu.ro")
    await schedule_past(db, user)
    await db[m.USERS].update_one(
        {"_id": later["_id"]}, {"$set": {"deletion_scheduled_at": m.now() + timedelta(days=5)}}
    )
    await db[m.USER_ROLES].insert_one(
        m.new_document(m.USER_ROLES, user_id=user["_id"], role="moderator")
    )
    await db[m.AUDIT_LOG].insert_one(
        m.new_document(m.AUDIT_LOG, actor_id=user["_id"], action="trail.edit")
    )
    first, second = Recorder(), Recorder()

    stats = await service.run_due_deletions(db, {"alpha": first, "beta": second})

    assert stats == {"deleted": 1, "failed": 0}
    assert first.calls == [user["_id"]]
    assert second.calls == [user["_id"]]
    assert await db[m.USERS].find_one({"_id": user["_id"]}) is None
    assert await db[m.USERS].find_one({"_id": keeper["_id"]}) is not None
    assert await db[m.USERS].find_one({"_id": later["_id"]}) is not None
    assert await db[m.USER_ROLES].count_documents({"user_id": user["_id"]}) == 0
    entry = await db[m.AUDIT_LOG].find_one({"action": "trail.edit"})
    assert entry is not None
    assert entry["actor_id"] is None
    # The address can be used for a new account.
    register = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "ana@exemplu.ro",
            "password": PASSWORD,
            "display_name": "Ana Pop",
            "locale": "ro",
            "accepted_terms_version": "2026-12",
        },
    )
    assert register.status_code == 202
    assert await db[m.USERS].count_documents({"email_lower": "ana@exemplu.ro"}) == 1


async def test_jobul_foloseste_modulele_din_registru(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = await account(db)
    await schedule_past(db, user)
    recorder = Recorder()
    monkeypatch.setattr(service, "collect_deleters", lambda: {"test": recorder})
    monkeypatch.setattr("montaro_api.modules.data_deletion.jobs.get_client", lambda: db.client)
    monkeypatch.setattr("montaro_api.modules.data_deletion.jobs.database_of", lambda client: db)

    assert await delete_scheduled_accounts({}) == {"deleted": 1, "failed": 0}
    assert recorder.calls == [user["_id"]]
    assert JOBS == [delete_scheduled_accounts]
    assert len(CRON_JOBS) == 1


async def test_modulele_reale_sunt_descoperite() -> None:
    from montaro_api.core.registry import collect_deleters

    assert {"auth", "saved_trails"} <= set(collect_deleters())


async def test_esecul_unui_modul_pastreaza_utilizatorul_si_numara_incercarea(
    db: Database, outbox: list[OutgoingEmail], ops_email: str
) -> None:
    user = await account(db)
    other = await account(db, email="ion@exemplu.ro")
    await schedule_past(db, user)
    await schedule_past(db, other)
    ok, broken = Recorder(), Recorder(fail=True)

    async def broken_for_ana(db_: Database, user_id: uuid.UUID) -> None:
        if user_id == user["_id"]:
            await broken(db_, user_id)

    deleters = {"alpha": ok, "beta": broken_for_ana}
    stats = await service.run_due_deletions(db, deleters)

    assert stats == {"deleted": 1, "failed": 1}
    assert await db[m.USERS].find_one({"_id": user["_id"]}) is not None
    assert await db[m.USERS].find_one({"_id": other["_id"]}) is None
    attempt = await db[DELETION_ATTEMPTS].find_one({"_id": user["_id"]})
    assert attempt is not None
    assert attempt["failures"] == 1
    assert attempt["last_error"] == "beta: RuntimeError"
    assert attempt["ops_notified_at"] is None
    assert outbox == []

    # The next days: the second failure is only counted, the third e-mails operations.
    for day in (1, 2):
        stats = await service.run_due_deletions(db, deleters, m.now() + timedelta(days=day))
        assert stats == {"deleted": 0, "failed": 1}
    attempt = await db[DELETION_ATTEMPTS].find_one({"_id": user["_id"]})
    assert attempt is not None
    assert attempt["failures"] == 3
    assert attempt["ops_notified_at"] is not None
    assert len(outbox) == 1
    assert outbox[0].to == OPS
    assert str(user["_id"]) in outbox[0].text
    assert "beta: RuntimeError" in outbox[0].text
    assert "ana@exemplu.ro" not in outbox[0].text

    # A fourth failure does not e-mail again; once the module works, the user is deleted.
    await service.run_due_deletions(db, deleters, m.now() + timedelta(days=3))
    assert len(outbox) == 1
    broken.fail = False
    stats = await service.run_due_deletions(db, deleters, m.now() + timedelta(days=4))
    assert stats == {"deleted": 1, "failed": 0}
    assert await db[m.USERS].find_one({"_id": user["_id"]}) is None
    assert await db[DELETION_ATTEMPTS].find_one({"_id": user["_id"]}) is None


async def test_fara_adresa_de_operare_a_treia_eroare_doar_se_logheaza(
    db: Database, outbox: list[OutgoingEmail], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "get_deletion_settings", lambda: DeletionSettings(ops_email=None))
    user = await account(db)
    await schedule_past(db, user)
    deleters = {"beta": Recorder(fail=True)}
    for day in range(3):
        await service.run_due_deletions(db, deleters, m.now() + timedelta(days=day))
    attempt = await db[DELETION_ATTEMPTS].find_one({"_id": user["_id"]})
    assert attempt is not None
    assert attempt["failures"] == 3
    assert attempt["ops_notified_at"] is None
    assert outbox == []
