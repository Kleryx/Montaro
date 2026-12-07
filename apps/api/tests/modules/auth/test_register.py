"""Registration, e-mail verification and resending the verification e-mail."""

from datetime import timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.schema import EMAIL_TOKENS

from .conftest import ME, PASSWORD, REGISTER, VERIFY, registration, token_in, verified_user

RESEND = "/api/v1/auth/resend-verification"


async def test_inregistrare_trimite_e_mailul_de_verificare(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    response = await client.post(REGISTER, json=registration())
    assert response.status_code == 202
    assert len(outbox) == 1
    message = outbox[0]
    assert message.to == "ana@exemplu.ro"
    assert "Confirmă adresa" in message.subject
    assert "/verify-email?token=" in message.html
    user = await db[m.USERS].find_one({"email_lower": "ana@exemplu.ro"})
    assert user is not None
    assert user["email_verified_at"] is None
    assert user["terms_version"] == "2026-12"
    assert user["terms_accepted_at"] is not None
    assert user["password_hash"].startswith("$argon2id$")
    assert PASSWORD not in str(user)
    # Only the SHA-256 of the token is stored.
    stored = await db[EMAIL_TOKENS].find_one({"user_id": user["_id"]})
    assert stored is not None
    assert stored["token_hash"] == crypto.token_hash(token_in(message))
    assert token_in(message) not in str(stored)


async def test_e_mail_in_engleza(client: AsyncClient, outbox: list[OutgoingEmail]) -> None:
    await client.post(REGISTER, json=registration(locale="en"))
    assert outbox[0].subject == "Confirm your e-mail address"
    assert "Confirm your e-mail address" in outbox[0].html


async def test_adresa_existenta_primeste_ai_deja_cont(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    response = await client.post(REGISTER, json=registration(display_name="Altcineva"))
    assert response.status_code == 202
    assert response.json() == {"status": "accepted"}
    assert len(outbox) == 1
    assert "deja" in outbox[0].subject
    assert "/verify-email" not in outbox[0].text
    # The existing account is untouched.
    same = await db[m.USERS].find_one({"_id": user["_id"]})
    assert same is not None
    assert same["display_name"] == user["display_name"]
    assert same["password_hash"] == user["password_hash"]
    assert await db[EMAIL_TOKENS].count_documents({}) == 0


async def test_raspunsul_e_identic_pentru_cont_nou_si_existent(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, email="exista@exemplu.ro")
    new = await client.post(REGISTER, json=registration("nou@exemplu.ro"))
    old = await client.post(REGISTER, json=registration("exista@exemplu.ro"))
    assert (new.status_code, new.json()) == (old.status_code, old.json())


async def test_adresa_in_majuscule_e_aceeasi(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await client.post(REGISTER, json=registration("ANA@Exemplu.RO"))
    assert "deja" in outbox[0].subject
    assert await db[m.USERS].count_documents({}) == 1


async def test_cont_neverificat_poate_fi_reinregistrat(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await client.post(REGISTER, json=registration(display_name="Prima"))
    await client.post(REGISTER, json=registration(display_name="A doua"))
    assert len(outbox) == 2
    assert await db[m.USERS].count_documents({}) == 1
    user = await db[m.USERS].find_one({})
    assert user is not None
    assert user["display_name"] == "A doua"
    # Only the newest link works.
    first = await client.post(VERIFY, json={"token": token_in(outbox[0])})
    assert first.status_code == 400
    second = await client.post(VERIFY, json={"token": token_in(outbox[1])})
    assert second.status_code == 200


@pytest.mark.parametrize("password", ["scurta", "123456789", "a" * 9, "password", "1234567890"])
async def test_parola_slaba(
    client: AsyncClient, outbox: list[OutgoingEmail], password: str
) -> None:
    # "1234567890" and "password" are in the common-passwords list; the others are too short.
    response = await client.post(REGISTER, json=registration(password=password))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "weak_password"
    assert outbox == []


async def test_parola_prea_lunga(client: AsyncClient) -> None:
    response = await client.post(REGISTER, json=registration(password="x" * 129))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "weak_password"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("email", "nu-e-adresa"),
        ("display_name", "A"),
        ("display_name", "x" * 51),
        ("locale", "fr"),
        ("accepted_terms_version", ""),
    ],
)
async def test_date_invalide(client: AsyncClient, field: str, value: Any) -> None:
    response = await client.post(REGISTER, json=registration(**{field: value}))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


async def test_verificarea_creeaza_sesiunea(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await client.post(REGISTER, json=registration())
    response = await client.post(VERIFY, json={"token": token_in(outbox[0])})
    assert response.status_code == 200, response.text
    user = response.json()["user"]
    assert user["email"] == "ana@exemplu.ro"
    assert user["email_verified"] is True
    assert user["roles"] == []
    assert user["deletion_scheduled_at"] is None
    assert user["totp_enabled"] is False
    assert "token" not in response.json()
    assert "montaro_session" in response.cookies
    assert (await client.get(ME)).json()["id"] == user["id"]


async def test_token_folosit_a_doua_oara(client: AsyncClient, outbox: list[OutgoingEmail]) -> None:
    await client.post(REGISTER, json=registration())
    token = token_in(outbox[0])
    assert (await client.post(VERIFY, json={"token": token})).status_code == 200
    client.cookies.clear()  # the first call logged this client in; the second is a new visitor
    again = await client.post(VERIFY, json={"token": token})
    assert again.status_code == 400
    assert again.json()["error"]["code"] == "invalid_token"


async def test_token_expirat(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await client.post(REGISTER, json=registration())
    await db[EMAIL_TOKENS].update_many({}, {"$set": {"expires_at": m.now() - timedelta(seconds=1)}})
    response = await client.post(VERIFY, json={"token": token_in(outbox[0])})
    assert response.status_code == 410
    assert response.json()["error"]["code"] == "token_expired"
    user = await db[m.USERS].find_one({})
    assert user is not None
    assert user["email_verified_at"] is None


async def test_token_valabil_24_de_ore(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await client.post(REGISTER, json=registration())
    row = await db[EMAIL_TOKENS].find_one({})
    assert row is not None
    assert timedelta(hours=23, minutes=59) < row["expires_at"] - m.now() <= timedelta(hours=24)


@pytest.mark.parametrize("token", ["nu-exista", "x" * 43, "a b"])
async def test_token_necunoscut(client: AsyncClient, token: str) -> None:
    response = await client.post(VERIFY, json={"token": token})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_token"


async def test_retrimitere(client: AsyncClient, db: Database, outbox: list[OutgoingEmail]) -> None:
    await client.post(REGISTER, json=registration())
    response = await client.post(RESEND, json={"email": "ana@exemplu.ro"})
    assert response.status_code == 204
    assert len(outbox) == 2
    assert token_in(outbox[0]) != token_in(outbox[1])
    # The new link works, the old one no longer does.
    assert (await client.post(VERIFY, json={"token": token_in(outbox[0])})).status_code == 400
    assert (await client.post(VERIFY, json={"token": token_in(outbox[1])})).status_code == 200


async def test_retrimitere_max_3_pe_ora(client: AsyncClient, outbox: list[OutgoingEmail]) -> None:
    await client.post(REGISTER, json=registration())
    outbox.clear()
    for _ in range(5):
        assert (await client.post(RESEND, json={"email": "ana@exemplu.ro"})).status_code == 204
    assert len(outbox) == 3


async def test_retrimitere_nu_dezvaluie_nimic(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, email="verificat@exemplu.ro")
    for email in ("verificat@exemplu.ro", "necunoscut@exemplu.ro"):
        response = await client.post(RESEND, json={"email": email})
        assert response.status_code == 204
        assert response.content == b""
    assert outbox == []
