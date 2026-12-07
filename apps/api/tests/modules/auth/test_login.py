"""Login: credentials, unverified and banned accounts, rate limit and the mobile client."""

from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import SESSIONS

from .conftest import LOGIN, ME, PASSWORD, login, verified_user


async def test_login_web_pune_cookie_urile(client: AsyncClient, db: Database) -> None:
    await verified_user(db, display_name="Ana Pop", locale="en")
    response = await login(client)
    assert response.status_code == 200, response.text
    body = response.json()
    assert "token" not in body
    assert body["user"]["email"] == "ana@exemplu.ro"
    assert body["user"]["display_name"] == "Ana Pop"
    assert body["user"]["locale"] == "en"
    assert body["user"]["email_verified"] is True
    assert body["user"]["deletion_scheduled_at"] is None
    set_cookies = response.headers.get_list("set-cookie")
    session = next(c for c in set_cookies if c.startswith("montaro_session="))
    csrf = next(c for c in set_cookies if c.startswith("montaro_csrf="))
    assert "httponly" in session.lower()
    assert "samesite=lax" in session.lower()
    assert "max-age=2592000" in session.lower()
    assert "httponly" not in csrf.lower()  # readable from JavaScript


async def test_cookie_secure_in_afara_dezvoltarii(
    client: AsyncClient, db: Database, monkeypatch: Any
) -> None:
    from montaro_api.core.config import get_settings

    await verified_user(db)
    monkeypatch.setenv("MONTARO_ENV", "production")
    get_settings.cache_clear()
    try:
        response = await login(client)
    finally:
        get_settings.cache_clear()
    session = next(c for c in response.headers.get_list("set-cookie") if "montaro_session=" in c)
    assert "secure" in session.lower()


async def test_aceeasi_eroare_pentru_parola_gresita_si_adresa_necunoscuta(
    client: AsyncClient, db: Database
) -> None:
    await verified_user(db)
    wrong = await client.post(
        LOGIN, json={"email": "ana@exemplu.ro", "password": "gresita-gresita"}
    )
    unknown = await client.post(
        LOGIN, json={"email": "nimeni@exemplu.ro", "password": "gresita-gresita"}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json()["error"]["code"] == "invalid_credentials"


async def test_cont_neverificat(client: AsyncClient, db: Database) -> None:
    await verified_user(db, email_verified_at=None)
    response = await login(client)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "email_not_verified"
    assert await db[SESSIONS].count_documents({}) == 0


async def test_parola_gresita_pe_cont_neverificat_nu_dezvaluie_starea(
    client: AsyncClient, db: Database
) -> None:
    await verified_user(db, email_verified_at=None)
    response = await client.post(
        LOGIN, json={"email": "ana@exemplu.ro", "password": "gresita-gresita"}
    )
    assert response.status_code == 401


async def test_cont_sters_nu_se_poate_autentifica(client: AsyncClient, db: Database) -> None:
    await verified_user(db, deleted_at=m.now())
    assert (await login(client)).status_code == 401


async def test_cont_suspendat(client: AsyncClient, db: Database) -> None:
    until = m.now() + timedelta(days=3)
    await verified_user(db, banned_until=until)
    response = await login(client)
    assert response.status_code == 403
    error = response.json()["error"]
    assert error["code"] == "account_banned"
    assert error["details"]["until"].endswith("Z")
    assert error["details"]["until"].startswith(until.strftime("%Y-%m-%dT%H:%M"))


async def test_suspendarea_expirata_nu_mai_conteaza(client: AsyncClient, db: Database) -> None:
    await verified_user(db, banned_until=m.now() - timedelta(minutes=1))
    assert (await login(client)).status_code == 200


async def test_al_saselea_esec_da_429(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    bad = {"email": "ana@exemplu.ro", "password": "gresita-gresita"}
    for _ in range(5):
        assert (await client.post(LOGIN, json=bad)).status_code == 401
    blocked = await client.post(LOGIN, json=bad)
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert 0 < int(blocked.headers["retry-after"]) <= 15 * 60
    # Even the right password is refused while the block lasts.
    assert (await login(client)).status_code == 429


async def test_limita_e_pe_adresa_si_ip(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await verified_user(db, email="bogdan@exemplu.ro")
    bad = {"email": "ana@exemplu.ro", "password": "gresita-gresita"}
    for _ in range(5):
        await client.post(LOGIN, json=bad)
    assert (await client.post(LOGIN, json=bad)).status_code == 429
    # Another address is not affected.
    assert (await login(client, "bogdan@exemplu.ro")).status_code == 200


async def test_succesul_sterge_contorul(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    bad = {"email": "ana@exemplu.ro", "password": "gresita-gresita"}
    for _ in range(4):
        await client.post(LOGIN, json=bad)
    assert (await login(client)).status_code == 200
    client.cookies.clear()
    for _ in range(5):
        assert (await client.post(LOGIN, json=bad)).status_code == 401


async def test_contorul_nu_contine_adresa(
    client: AsyncClient, db: Database, fake_redis: Any
) -> None:
    await client.post(LOGIN, json={"email": "secret@exemplu.ro", "password": "gresita-gresita"})
    keys = [k async for k in fake_redis.scan_iter("*")]
    assert keys
    assert all("secret" not in k and "exemplu" not in k for k in keys)


async def test_client_mobil_primeste_token_fara_cookie(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    response = await login(client, **{"X-Client": "mobile"})
    assert response.status_code == 200
    token = response.json()["token"]
    assert len(token) == 43  # 32 bytes, base64url without padding
    assert "set-cookie" not in response.headers
    assert not client.cookies
    me = await client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "ana@exemplu.ro"
    assert (await client.get(ME)).status_code == 401  # no token, no cookie


async def test_in_baza_se_pastreaza_doar_hash_ul(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    token = (await login(client, **{"X-Client": "mobile"})).json()["token"]
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert token not in str(row)
    assert len(row["token_hash"]) == 32
    assert row["ip_prefix"] is not None
    assert row["revoked_at"] is None
    assert timedelta(days=29, hours=23) < row["expires_at"] - m.now() <= timedelta(days=30)


async def test_user_agent_se_taie_la_200_de_caractere(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client, **{"User-Agent": "x" * 500})
    row = await db[SESSIONS].find_one({})
    assert row is not None
    assert len(row["user_agent"]) == 200


async def test_date_invalide(client: AsyncClient) -> None:
    response = await client.post(LOGIN, json={"email": "nu-e-adresa", "password": PASSWORD})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
