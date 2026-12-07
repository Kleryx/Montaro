"""POST /api/v1/me/email and /api/v1/me/email/confirm."""

from datetime import timedelta

from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth.schema import EMAIL_TOKENS
from montaro_api.modules.auth.service import create_session

from .conftest import (
    EMAIL,
    EMAIL_CONFIRM,
    PASSWORD,
    csrf,
    link_token,
    login,
    verified_user,
)

NEW = "ana.noua@exemplu.ro"


async def ask(client: AsyncClient, **body: str) -> Response:
    payload = {"new_email": NEW, "password": PASSWORD, **body}
    return await client.post(EMAIL, json=payload, headers=csrf(client))


async def test_fara_sesiune_401(client: AsyncClient) -> None:
    response = await client.post(EMAIL, json={"new_email": NEW, "password": PASSWORD})
    assert response.status_code == 401


async def test_cerere_trimite_linkul_la_adresa_noua(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    await login(client)
    response = await client.post(
        EMAIL, json={"new_email": NEW, "password": PASSWORD}, headers=csrf(client)
    )
    assert response.status_code == 202
    assert len(outbox) == 1
    assert outbox[0].to == NEW
    assert "confirm-email-change?token=" in outbox[0].text
    assert "24 de ore" in outbox[0].text
    row = await db[EMAIL_TOKENS].find_one({"purpose": "change_email"})
    assert row is not None
    assert row["new_email"] == NEW
    assert row["user_id"] == user["_id"]
    assert row["expires_at"] - m.now() > timedelta(hours=23, minutes=55)
    assert row["expires_at"] - m.now() <= timedelta(hours=24)
    # The address does not change before the link is opened.
    row_after = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row_after is not None
    assert row_after["email"] == "ana@exemplu.ro"


async def test_parola_gresita_401_si_nu_trimite_nimic(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(
        EMAIL, json={"new_email": NEW, "password": "parola-gresita-1"}, headers=csrf(client)
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
    assert outbox == []
    assert await db[EMAIL_TOKENS].count_documents({}) == 0


async def test_fara_parola_in_cerere_401(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(EMAIL, json={"new_email": NEW}, headers=csrf(client))
    assert response.status_code == 401


async def test_adresa_invalida_422(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(
        EMAIL, json={"new_email": "nu-e-adresa", "password": PASSWORD}, headers=csrf(client)
    )
    assert response.status_code == 422


async def test_confirmare_schimba_adresa_si_anunta_adresa_veche(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db, locale="en")
    await login(client)
    await client.post(EMAIL, json={"new_email": NEW, "password": PASSWORD}, headers=csrf(client))
    token = link_token(outbox[0])
    outbox.clear()
    response = await client.post(EMAIL_CONFIRM, json={"token": token}, headers=csrf(client))
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == NEW
    assert body["email_verified"] is True
    row = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row is not None
    assert row["email"] == NEW
    assert row["email_lower"] == NEW
    assert len(outbox) == 1
    assert outbox[0].to == "ana@exemplu.ro"
    assert outbox[0].subject == "Your account address was changed"
    assert NEW in outbox[0].text
    # Signing in works with the new address only.
    client.cookies.clear()
    assert (await login(client, email=NEW)).status_code == 200
    client.cookies.clear()
    assert (await login(client)).status_code == 401


async def test_adresa_veche_primeste_mesajul_in_romana(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    await ask(client)
    await client.post(EMAIL_CONFIRM, json={"token": link_token(outbox[0])}, headers=csrf(client))
    assert outbox[1].subject == "Adresa contului a fost schimbată"
    assert outbox[1].to == "ana@exemplu.ro"


async def test_linkul_se_poate_folosi_o_singura_data(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    await ask(client)
    token = link_token(outbox[0])
    assert (
        await client.post(EMAIL_CONFIRM, json={"token": token}, headers=csrf(client))
    ).status_code == 200
    response = await client.post(EMAIL_CONFIRM, json={"token": token}, headers=csrf(client))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_token"


async def test_link_expirat_410(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    await ask(client)
    await db[EMAIL_TOKENS].update_one({}, {"$set": {"expires_at": m.now() - timedelta(seconds=1)}})
    response = await client.post(
        EMAIL_CONFIRM, json={"token": link_token(outbox[0])}, headers=csrf(client)
    )
    assert response.status_code == 410
    assert response.json()["error"]["code"] == "token_expired"
    row = await db[m.USERS].find_one({})
    assert row is not None
    assert row["email"] == "ana@exemplu.ro"


async def test_token_necunoscut_sau_de_alt_scop_400(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(EMAIL_CONFIRM, json={"token": "nu-exista"}, headers=csrf(client))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_token"


async def test_cererea_noua_anuleaza_linkul_vechi(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    await ask(client)
    await ask(client, new_email="alta.adresa@exemplu.ro")
    first, second = link_token(outbox[0]), link_token(outbox[1])
    assert (
        await client.post(EMAIL_CONFIRM, json={"token": first}, headers=csrf(client))
    ).status_code == 400
    response = await client.post(EMAIL_CONFIRM, json={"token": second}, headers=csrf(client))
    assert response.json()["email"] == "alta.adresa@exemplu.ro"


async def test_tokenul_altui_utilizator_nu_merge(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await verified_user(db, email="radu@exemplu.ro")
    await login(client)
    await ask(client)
    token = link_token(outbox[0])
    client.cookies.clear()
    await login(client, email="radu@exemplu.ro")
    response = await client.post(EMAIL_CONFIRM, json={"token": token}, headers=csrf(client))
    assert response.status_code == 400
    row = await db[m.USERS].find_one({"email_lower": "radu@exemplu.ro"})
    assert row is not None


async def test_adresa_deja_folosita_da_202_fara_link(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await verified_user(db, email=NEW, locale="en")
    await login(client)
    response = await ask(client)
    assert response.status_code == 202
    assert response.json() == {"status": "accepted"}
    assert len(outbox) == 1
    assert outbox[0].to == NEW
    assert outbox[0].subject == "A Montaro account with this address already exists"
    assert "confirm-email-change" not in outbox[0].text
    assert await db[EMAIL_TOKENS].count_documents({"purpose": "change_email"}) == 0


async def test_adresa_deja_folosita_nu_difera_la_vedere_de_una_libera(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await verified_user(db, email=NEW)
    await login(client)
    taken = await ask(client)
    free = await ask(client, new_email="libera@exemplu.ro")
    assert taken.status_code == free.status_code == 202
    assert taken.json() == free.json()


async def test_adresa_luata_intre_timp_da_409(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    await login(client)
    await ask(client)
    token = link_token(outbox[0])
    await verified_user(db, email=NEW)  # the address is registered before the link is opened
    outbox.clear()
    response = await client.post(EMAIL_CONFIRM, json={"token": token}, headers=csrf(client))
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_taken"
    row = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row is not None
    assert row["email"] == "ana@exemplu.ro"
    assert outbox == []


async def test_cont_fara_parola_cere_confirm_email(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, password_hash=None)
    # No password: the session comes from the database, as with a Google/Apple sign-in.
    user = await db[m.USERS].find_one({})
    assert user is not None
    token = await create_session(db, user["_id"], "Telefon/1.0", None)
    headers = {"Authorization": f"Bearer {token}"}

    bad = await client.post(EMAIL, json={"new_email": NEW}, headers=headers)
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "confirm_email_mismatch"
    wrong = await client.post(
        EMAIL, json={"new_email": NEW, "confirm_email": "altcineva@exemplu.ro"}, headers=headers
    )
    assert wrong.status_code == 422
    assert outbox == []

    ok = await client.post(
        EMAIL, json={"new_email": NEW, "confirm_email": "ANA@exemplu.ro"}, headers=headers
    )
    assert ok.status_code == 202
    assert outbox[0].to == NEW
    confirmed = await client.post(
        EMAIL_CONFIRM, json={"token": link_token(outbox[0])}, headers=headers
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["email"] == NEW


async def test_cont_cu_parola_nu_poate_inlocui_parola_cu_confirm_email(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    response = await client.post(
        EMAIL, json={"new_email": NEW, "confirm_email": "ana@exemplu.ro"}, headers=csrf(client)
    )
    assert response.status_code == 401
    assert outbox == []
