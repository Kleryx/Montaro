"""Forgot password and password reset: e-mails, one-time tokens, sessions and the rate limit."""

import re
from datetime import timedelta

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto, service
from montaro_api.modules.auth.schema import EMAIL_TOKENS, SESSIONS

from .conftest import LOGIN, ME, PASSWORD, login, verified_user

FORGOT = "/api/v1/auth/password/forgot"
RESET = "/api/v1/auth/password/reset"
NEW_PASSWORD = "o-parola-noua-si-lunga-42"  # noqa: S105
IGNORE_RO = "Dacă nu ai cerut tu resetarea, ignoră acest mesaj."


def reset_token_in(message: OutgoingEmail) -> str:
    """The token inside the reset link of an e-mail."""
    found = re.search(r"/reset-password\?token=([A-Za-z0-9_-]+)", message.text)
    assert found, message.text
    return found.group(1)


async def request_token(client: AsyncClient, outbox: list[OutgoingEmail]) -> str:
    response = await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 204
    return reset_token_in(outbox[-1])


async def test_forgot_trimite_e_mailul_pentru_adresa_existenta(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    response = await client.post(FORGOT, json={"email": "Ana@Exemplu.ro"})
    assert response.status_code == 204
    assert response.content == b""
    assert len(outbox) == 1
    message = outbox[0]
    assert message.to == "ana@exemplu.ro"
    assert "Resetează parola" in message.subject
    assert IGNORE_RO in message.text
    assert IGNORE_RO in message.html
    assert "UTC" in message.text
    token = reset_token_in(message)
    # Only the SHA-256 of the token is stored, valid for one hour.
    stored = await db[EMAIL_TOKENS].find_one({"user_id": user["_id"], "purpose": "reset_password"})
    assert stored is not None
    assert stored["token_hash"] == crypto.token_hash(token)
    assert token not in str(stored)
    assert stored["used_at"] is None
    remaining = stored["expires_at"] - m.now()
    assert timedelta(minutes=59) < remaining <= timedelta(hours=1)


async def test_forgot_in_engleza(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, locale="en")
    await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert outbox[0].subject == "Reset your Montaro password"
    assert "If you did not request this reset, ignore this message." in outbox[0].text
    assert "/reset-password?token=" in outbox[0].html


async def test_forgot_adresa_inexistenta_da_acelasi_raspuns_fara_e_mail(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, email="exista@exemplu.ro")
    known = await client.post(FORGOT, json={"email": "exista@exemplu.ro"})
    unknown = await client.post(FORGOT, json={"email": "nu-exista@exemplu.ro"})
    assert known.status_code == unknown.status_code == 204
    assert known.content == unknown.content
    assert [message.to for message in outbox] == ["exista@exemplu.ro"]
    assert await db[EMAIL_TOKENS].count_documents({}) == 1


async def test_forgot_cont_neverificat_nu_trimite_nimic(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, email_verified_at=None)
    response = await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 204
    assert outbox == []
    assert await db[EMAIL_TOKENS].count_documents({}) == 0


async def test_forgot_cont_sters_nu_trimite_nimic(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, deleted_at=m.now())
    response = await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 204
    assert outbox == []


async def test_forgot_cont_fara_parola_primeste_explicatia(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, password_hash=None)
    response = await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 204
    assert len(outbox) == 1
    assert "nu are parolă" in outbox[0].subject
    assert "Google" in outbox[0].text
    assert "Apple" in outbox[0].text
    assert "/reset-password" not in outbox[0].text
    assert await db[EMAIL_TOKENS].count_documents({}) == 0


async def test_forgot_cont_fara_parola_in_engleza(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, password_hash=None, locale="en")
    await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert outbox[0].subject == "Your Montaro account has no password"
    assert "Google or Apple" in outbox[0].text


async def test_forgot_adresa_invalida_e_422(client: AsyncClient) -> None:
    response = await client.post(FORGOT, json={"email": "nu-e-adresa"})
    assert response.status_code == 422


async def test_forgot_a_sasea_cerere_in_aceeasi_ora_da_429(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    for _ in range(5):
        assert (await client.post(FORGOT, json={"email": "ana@exemplu.ro"})).status_code == 204
    response = await client.post(FORGOT, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "rate_limited"
    assert 1 <= int(response.headers["Retry-After"]) <= 3600
    assert len(outbox) == 5  # the blocked request sent nothing


async def test_forgot_limita_numara_si_adresele_inexistente(
    client: AsyncClient, outbox: list[OutgoingEmail]
) -> None:
    for number in range(5):
        response = await client.post(FORGOT, json={"email": f"nimeni{number}@exemplu.ro"})
        assert response.status_code == 204
    assert (await client.post(FORGOT, json={"email": "altcineva@exemplu.ro"})).status_code == 429
    assert outbox == []


async def test_resetarea_schimba_parola_si_trimite_password_changed(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    token = await request_token(client, outbox)
    response = await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 204
    assert response.content == b""
    # The new password works, the old one does not.
    assert (await login(client)).status_code == 401
    ok = await client.post(LOGIN, json={"email": "ana@exemplu.ro", "password": NEW_PASSWORD})
    assert ok.status_code == 200
    stored = await db[m.USERS].find_one({"_id": user["_id"]})
    assert stored is not None
    assert stored["password_hash"].startswith("$argon2id$")
    assert NEW_PASSWORD not in str(stored)
    # The owner is told.
    assert len(outbox) == 2
    assert outbox[1].to == "ana@exemplu.ro"
    assert "parola" in outbox[1].subject.lower()
    assert NEW_PASSWORD not in outbox[1].text
    assert token not in outbox[1].text


async def test_resetarea_in_engleza_trimite_password_changed_in_engleza(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, locale="en")
    token = await request_token(client, outbox)
    await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    assert outbox[1].subject == "Your password was changed"
    assert "all open sessions were signed out" in outbox[1].text


async def test_resetarea_revoca_toate_sesiunile(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    token = await request_token(client, outbox)
    await login(client)
    await service.create_session(db, user["_id"], "alt-telefon", None)  # a second session
    assert await db[SESSIONS].count_documents({"user_id": user["_id"], "revoked_at": None}) == 2
    assert (await client.get(ME)).status_code == 200
    csrf = {"X-CSRF-Token": client.cookies["montaro_csrf"]}
    response = await client.post(
        RESET, json={"token": token, "password": NEW_PASSWORD}, headers=csrf
    )
    assert response.status_code == 204
    assert await db[SESSIONS].count_documents({"user_id": user["_id"], "revoked_at": None}) == 0
    assert (await client.get(ME)).status_code == 401


async def test_tokenul_se_poate_folosi_o_singura_data(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    token = await request_token(client, outbox)
    first = await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    assert first.status_code == 204
    again = await client.post(RESET, json={"token": token, "password": "alta-parola-lunga-77"})
    assert again.status_code == 400
    assert again.json()["error"]["code"] == "invalid_token"
    # The password set by the first use is still the current one.
    ok = await client.post(LOGIN, json={"email": "ana@exemplu.ro", "password": NEW_PASSWORD})
    assert ok.status_code == 200
    assert len(outbox) == 2  # no second "password changed" e-mail


async def test_un_token_nou_il_invalideaza_pe_cel_vechi(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    old = await request_token(client, outbox)
    new = await request_token(client, outbox)
    assert old != new
    stale = await client.post(RESET, json={"token": old, "password": NEW_PASSWORD})
    assert stale.status_code == 400
    assert stale.json()["error"]["code"] == "invalid_token"
    fresh = await client.post(RESET, json={"token": new, "password": NEW_PASSWORD})
    assert fresh.status_code == 204


async def test_token_expirat_da_410(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    token = await request_token(client, outbox)
    await db[EMAIL_TOKENS].update_one(
        {"token_hash": crypto.token_hash(token)},
        {"$set": {"expires_at": m.now() - timedelta(seconds=1)}},
    )
    response = await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 410
    assert response.json()["error"]["code"] == "token_expired"
    assert (await login(client)).status_code == 200  # the old password is unchanged
    assert len(outbox) == 1


async def test_parola_slaba_da_422_si_nu_consuma_tokenul(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    token = await request_token(client, outbox)
    for weak in ("scurta", "1234567890", "x" * 129):
        response = await client.post(RESET, json={"token": token, "password": weak})
        assert response.status_code == 422, weak
        assert response.json()["error"]["code"] == "weak_password"
    assert (await login(client)).status_code == 200  # nothing changed, no sessions revoked yet
    assert len(outbox) == 1
    csrf = {"X-CSRF-Token": client.cookies["montaro_csrf"]}  # the login above opened a session
    retry = await client.post(RESET, json={"token": token, "password": NEW_PASSWORD}, headers=csrf)
    assert retry.status_code == 204


async def test_token_necunoscut_da_400(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    response = await client.post(RESET, json={"token": "nu-exista", "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_token"


async def test_token_de_alt_scop_nu_reseteaza_parola(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db, email_verified_at=None)
    # A verification token must not work as a reset token.
    token = await service.issue_token(db, user["_id"], "verify_email", timedelta(hours=24))
    response = await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_token"


async def test_cerere_fara_campuri_e_422(client: AsyncClient) -> None:
    assert (await client.post(RESET, json={"token": "x"})).status_code == 422
    assert (await client.post(RESET, json={"password": NEW_PASSWORD})).status_code == 422


async def test_parola_veche_nu_mai_e_acceptata_dupa_resetare(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    token = await request_token(client, outbox)
    await client.post(RESET, json={"token": token, "password": NEW_PASSWORD})
    old = await client.post(LOGIN, json={"email": "ana@exemplu.ro", "password": PASSWORD})
    assert old.status_code == 401
