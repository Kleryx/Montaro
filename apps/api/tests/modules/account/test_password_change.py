"""POST /api/v1/me/password."""

from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.schema import SESSIONS
from montaro_api.modules.auth.service import create_session

from .conftest import (
    ME,
    NEW_PASSWORD,
    PASSWORD,
    PASSWORD_URL,
    bearer,
    csrf,
    login,
    other_device,
    verified_user,
)

AUTH_ME = "/api/v1/auth/me"


async def change(client: AsyncClient, **body: str) -> Response:
    payload = {"current_password": PASSWORD, "new_password": NEW_PASSWORD, **body}
    return await client.post(PASSWORD_URL, json=payload, headers=csrf(client))


async def test_fara_sesiune_401(client: AsyncClient) -> None:
    response = await client.post(
        PASSWORD_URL, json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    )
    assert response.status_code == 401


async def test_schimba_parola_si_pastreaza_sesiunea_curenta(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    await login(client)
    response = await client.post(
        PASSWORD_URL,
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=csrf(client),
    )
    assert response.status_code == 204
    assert response.content == b""
    row = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row is not None
    assert crypto.verify_password(row["password_hash"], NEW_PASSWORD)
    assert not crypto.verify_password(row["password_hash"], PASSWORD)
    assert (await client.get(AUTH_ME)).status_code == 200  # the current session still works
    assert (await client.get(ME + "/sessions")).status_code == 200


async def test_revoca_celelalte_sesiuni(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    token = await other_device(client)
    await login(client)  # the web session is the current one
    mobile = await other_device(client, "Alt telefon/2.0")
    assert (await client.get(AUTH_ME, headers=bearer(token))).status_code == 200
    response = await client.post(
        PASSWORD_URL,
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=csrf(client),
    )
    assert response.status_code == 204
    client_cookies = dict(client.cookies)
    client.cookies.clear()
    assert (await client.get(AUTH_ME, headers=bearer(token))).status_code == 401
    assert (await client.get(AUTH_ME, headers=bearer(mobile))).status_code == 401
    client.cookies.update(client_cookies)
    assert (await client.get(AUTH_ME)).status_code == 200
    live = await db[SESSIONS].count_documents({"revoked_at": None})
    assert live == 1


async def test_trimite_emailul_password_changed(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    await change(client)
    assert len(outbox) == 1
    assert outbox[0].to == "ana@exemplu.ro"
    assert outbox[0].subject == "Parola ta a fost schimbată"
    assert NEW_PASSWORD not in outbox[0].text + outbox[0].html


async def test_email_in_engleza(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db, locale="en")
    await login(client)
    await change(client)
    assert outbox[0].subject == "Your password was changed"


async def test_parola_curenta_gresita_401(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    user = await verified_user(db)
    await login(client)
    response = await change(client, current_password="parola-gresita-1")  # noqa: S106
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
    row = await db[m.USERS].find_one({"_id": user["_id"]})
    assert row is not None
    assert crypto.verify_password(row["password_hash"], PASSWORD)
    assert outbox == []
    assert await db[SESSIONS].count_documents({"revoked_at": None}) == 1


async def test_parola_noua_slaba_422(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    other = await other_device(client)
    await login(client)
    for weak in ("scurta", "x" * 129, "1234567890"):
        response = await change(client, new_password=weak)
        assert response.status_code == 422, weak
        assert response.json()["error"]["code"] == "weak_password"
    assert outbox == []
    assert await db[SESSIONS].count_documents({"revoked_at": None}) == 2
    assert (await client.get(AUTH_ME, headers=bearer(other))).status_code == 200


async def test_cont_fara_parola_primeste_401(client: AsyncClient, db: Database) -> None:
    user = await verified_user(db, password_hash=None)
    token = await create_session(db, user["_id"], None, None)
    response = await client.post(
        PASSWORD_URL,
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=bearer(token),
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


async def test_cu_token_bearer_pastreaza_sesiunea_acelui_token(
    client: AsyncClient, db: Database, outbox: list[OutgoingEmail]
) -> None:
    await verified_user(db)
    await login(client)
    mobile = await other_device(client)
    client.cookies.clear()
    response = await client.post(
        PASSWORD_URL,
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=bearer(mobile),
    )
    assert response.status_code == 204
    assert (await client.get(AUTH_ME, headers=bearer(mobile))).status_code == 200
    assert await db[SESSIONS].count_documents({"revoked_at": None}) == 1
