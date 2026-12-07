"""Two-step verification: setup, enabling, login with a code or a recovery code, limits."""

import time
from typing import Any

import pytest
from cryptography.fernet import Fernet
from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth import mfa, totp
from montaro_api.modules.auth.schema import RECOVERY_CODES

from .conftest import ME, PASSWORD, login, verified_user

LOGIN_MFA = "/api/v1/auth/login/mfa"
SETUP = "/api/v1/me/2fa/setup"
ENABLE = "/api/v1/me/2fa/enable"
DISABLE = "/api/v1/me/2fa/disable"
EMAIL = "ana@exemplu.ro"


@pytest.fixture(autouse=True)
def _totp_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONTARO_AUTH_TOTP_KEY", Fernet.generate_key().decode())


def code_now(secret: str, offset: int = 0) -> str:
    return totp.code_at(secret, int(time.time() // totp.STEP_S) + offset)


async def post(client: AsyncClient, path: str, **body: Any) -> Response:
    headers = (
        {"X-CSRF-Token": client.cookies["montaro_csrf"]} if "montaro_csrf" in client.cookies else {}
    )
    return await client.post(path, json=body, headers=headers)


async def enabled_user(client: AsyncClient, db: Database, **fields: Any) -> tuple[str, list[str]]:
    """A verified user with 2FA on, signed out. Returns the secret and the recovery codes."""
    await verified_user(db, **fields)
    assert (await login(client)).status_code == 200
    secret = (await post(client, SETUP)).json()["secret"]
    enabled = await post(client, ENABLE, code=code_now(secret))
    assert enabled.status_code == 200, enabled.text
    await post(client, "/api/v1/auth/logout")
    client.cookies.clear()
    return secret, enabled.json()["recovery_codes"]


async def first_step(client: AsyncClient) -> str:
    response = await login(client)
    assert response.status_code == 200, response.text
    assert response.json()["mfa_required"] is True
    token: str = response.json()["mfa_token"]
    return token


def test_rfc_6238_vector() -> None:
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # noqa: S105 - "12345678901234567890", RFC 6238
    assert totp.code_at(secret, 59 // 30) == "287082"
    assert totp.verify_code(secret, "287082", at=59)
    assert totp.verify_code(secret, "287082", at=59 + 30)  # one step later is still accepted
    assert not totp.verify_code(secret, "287082", at=59 + 90)
    assert not totp.verify_code(secret, "28708", at=59)
    assert not totp.verify_code(secret, "abcdef", at=59)


async def test_setup_da_secretul_si_adresa_otpauth(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    response = await post(client, SETUP)
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["secret"]) == 32
    assert body["otpauth_url"].startswith("otpauth://totp/Montaro%3Aana%40exemplu.ro?")
    assert f"secret={body['secret']}" in body["otpauth_url"]
    assert "issuer=Montaro" in body["otpauth_url"]
    user = await db[m.USERS].find_one({"email_lower": EMAIL})
    assert user is not None and user.get("totp_enabled_at") is None  # nothing is on yet


async def test_setup_cere_autentificare(client: AsyncClient) -> None:
    response = await client.post(SETUP)
    assert response.status_code == 401


async def test_fara_cheie_configurata_503(
    client: AsyncClient, db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    await verified_user(db)
    await login(client)
    monkeypatch.delenv("MONTARO_AUTH_TOTP_KEY")
    response = await post(client, SETUP)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


async def test_cod_gresit_nu_activeaza(client: AsyncClient, db: Database) -> None:
    await verified_user(db)
    await login(client)
    secret = (await post(client, SETUP)).json()["secret"]
    wrong = f"{(int(code_now(secret)) + 1) % 10**6:06d}"
    assert wrong not in {code_now(secret, offset) for offset in (-1, 0, 1)}
    response = await post(client, ENABLE, code=wrong)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_code"
    user = await db[m.USERS].find_one({"email_lower": EMAIL})
    assert user is not None and user.get("totp_enabled_at") is None
    assert (await client.get(ME)).json()["totp_enabled"] is False
    assert await db[RECOVERY_CODES].count_documents({}) == 0


async def test_activare_fara_setup_sau_dupa_expirare(
    client: AsyncClient, db: Database, fake_redis: Any
) -> None:
    await verified_user(db)
    await login(client)
    response = await post(client, ENABLE, code="123456")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "totp_setup_expired"

    secret = (await post(client, SETUP)).json()["secret"]
    keys = [key async for key in fake_redis.scan_iter("auth:totp_pending:*")]
    assert len(keys) == 1
    assert 0 < await fake_redis.ttl(keys[0]) <= 600
    await fake_redis.delete(keys[0])  # the 10 minutes ran out
    expired = await post(client, ENABLE, code=code_now(secret))
    assert expired.json()["error"]["code"] == "totp_setup_expired"


async def test_activare_da_zece_coduri_si_pastreaza_secretul_criptat(
    client: AsyncClient, db: Database
) -> None:
    await verified_user(db)
    await login(client)
    secret = (await post(client, SETUP)).json()["secret"]
    response = await post(client, ENABLE, code=code_now(secret))
    assert response.status_code == 200, response.text
    codes = response.json()["recovery_codes"]
    assert len(codes) == len(set(codes)) == 10

    assert (await client.get(ME)).json()["totp_enabled"] is True
    user = await db[m.USERS].find_one({"email_lower": EMAIL})
    assert user is not None
    stored = user["totp_secret_encrypted"]
    assert stored != secret and secret not in stored  # never in the clear
    assert totp.decrypt_secret(stored) == secret
    assert user["totp_enabled_at"] is not None

    rows = await db[RECOVERY_CODES].find({"user_id": user["_id"]}).to_list(None)
    assert len(rows) == 10 and all(row["used_at"] is None for row in rows)
    assert {row["code_hash"] for row in rows} == {totp.recovery_hash(c) for c in codes}
    assert all(c.encode() not in row["code_hash"] for row in rows for c in codes)
    assert (await post(client, SETUP)).status_code == 409  # already on


async def test_login_cere_al_doilea_pas(client: AsyncClient, db: Database) -> None:
    secret, _ = await enabled_user(client, db)
    response = await login(client)
    assert response.status_code == 200
    assert set(response.json()) == {"mfa_required", "mfa_token"}
    assert not any("montaro_session" in c for c in response.headers.get_list("set-cookie"))
    assert (await client.get(ME)).status_code == 401  # no session yet

    done = await post(
        client, LOGIN_MFA, mfa_token=response.json()["mfa_token"], code=code_now(secret)
    )
    assert done.status_code == 200, done.text
    assert done.json()["user"]["totp_enabled"] is True
    assert (await client.get(ME)).status_code == 200


async def test_toleranta_un_pas(client: AsyncClient, db: Database) -> None:
    secret, _ = await enabled_user(client, db)
    for offset in (-1, 1):
        token = await first_step(client)
        done = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret, offset))
        assert done.status_code == 200, (offset, done.text)
        client.cookies.clear()
    token = await first_step(client)
    far = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret, 3))
    assert far.status_code == 401
    assert far.json()["error"]["code"] == "invalid_code"


async def test_cod_de_recuperare_merge_o_singura_data(client: AsyncClient, db: Database) -> None:
    _, recovery = await enabled_user(client, db)
    token = await first_step(client)
    done = await post(client, LOGIN_MFA, mfa_token=token, code=recovery[0].upper())
    assert done.status_code == 200, done.text
    client.cookies.clear()

    token = await first_step(client)
    again = await post(client, LOGIN_MFA, mfa_token=token, code=recovery[0])
    assert again.status_code == 401
    assert again.json()["error"]["code"] == "invalid_code"
    other = await post(client, LOGIN_MFA, mfa_token=token, code=recovery[1])
    assert other.status_code == 200
    assert await db[RECOVERY_CODES].count_documents({"used_at": {"$ne": None}}) == 2


async def test_cinci_coduri_gresite_dau_429(client: AsyncClient, db: Database) -> None:
    secret, _ = await enabled_user(client, db)
    token = await first_step(client)
    for _ in range(5):
        response = await post(client, LOGIN_MFA, mfa_token=token, code="000000x")
        assert response.status_code == 401
    blocked = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert int(blocked.headers["retry-after"]) > 0
    # A new password step does not clear the counter.
    fresh = await first_step(client)
    still = await post(client, LOGIN_MFA, mfa_token=fresh, code=code_now(secret))
    assert still.status_code == 429


async def test_mfa_token_invalid_sau_expirat(
    client: AsyncClient, db: Database, fake_redis: Any
) -> None:
    secret, _ = await enabled_user(client, db)
    bogus = await post(client, LOGIN_MFA, mfa_token="nu-exista", code=code_now(secret))  # noqa: S106
    assert bogus.status_code == 401
    assert bogus.json()["error"]["code"] == "invalid_mfa_token"

    token = await first_step(client)
    keys = [key async for key in fake_redis.scan_iter("auth:mfa_token:*")]
    assert len(keys) == 1 and 0 < await fake_redis.ttl(keys[0]) <= mfa.MFA_TOKEN_TTL_S == 300
    await fake_redis.delete(keys[0])  # the 5 minutes ran out
    late = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))
    assert late.json()["error"]["code"] == "invalid_mfa_token"


async def test_tokenul_mfa_se_foloseste_o_singura_data(client: AsyncClient, db: Database) -> None:
    secret, _ = await enabled_user(client, db)
    token = await first_step(client)
    assert (
        await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))
    ).status_code == 200
    again = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))
    assert again.json()["error"]["code"] == "invalid_mfa_token"


async def test_dezactivare_cere_parola_si_cod(client: AsyncClient, db: Database) -> None:
    secret, _ = await enabled_user(client, db)
    token = await first_step(client)
    await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))

    both_missing = await post(client, DISABLE, code=code_now(secret))
    assert both_missing.status_code == 422
    wrong_password = await post(
        client,
        DISABLE,
        password="parola-gresita-123",  # noqa: S106
        code=code_now(secret),
    )
    assert wrong_password.status_code == 401
    wrong_code = await post(client, DISABLE, password=PASSWORD, code="000000")
    assert wrong_code.status_code == 400
    assert (await client.get(ME)).json()["totp_enabled"] is True

    done = await post(client, DISABLE, password=PASSWORD, code=code_now(secret))
    assert done.status_code == 204
    assert (await client.get(ME)).json()["totp_enabled"] is False
    user = await db[m.USERS].find_one({"email_lower": EMAIL})
    assert user is not None
    assert user["totp_secret_encrypted"] is None and user["totp_enabled_at"] is None
    assert await db[RECOVERY_CODES].count_documents({}) == 0

    await post(client, "/api/v1/auth/logout")
    client.cookies.clear()
    plain = await login(client)
    assert "user" in plain.json() and "mfa_required" not in plain.json()


async def test_dezactivare_cu_cod_de_recuperare(client: AsyncClient, db: Database) -> None:
    secret, recovery = await enabled_user(client, db)
    await post(client, LOGIN_MFA, mfa_token=await first_step(client), code=code_now(secret))
    done = await post(client, DISABLE, password=PASSWORD, code=recovery[3])
    assert done.status_code == 204


async def test_dezactivare_cont_fara_parola_cere_adresa(
    client: AsyncClient, db: Database, fake_redis: Any
) -> None:
    secret, _ = await enabled_user(client, db)
    await db[m.USERS].update_one({"email_lower": EMAIL}, {"$set": {"password_hash": None}})
    user = await db[m.USERS].find_one({"email_lower": EMAIL})
    assert user is not None
    # Sign in with the second step only (the account has no password to log in with).
    token = await mfa.issue_mfa_token(fake_redis, user["_id"])
    done = await post(client, LOGIN_MFA, mfa_token=token, code=code_now(secret))
    assert done.status_code == 200
    wrong = await post(client, DISABLE, confirm_email="altcineva@exemplu.ro", code=code_now(secret))
    assert wrong.status_code == 401
    ok = await post(client, DISABLE, confirm_email="ANA@exemplu.ro", code=code_now(secret))
    assert ok.status_code == 204


async def test_contul_cu_2fa_nu_primeste_sesiune_la_login_cu_parola(
    client: AsyncClient, db: Database
) -> None:
    await enabled_user(client, db)
    response = await login(client)
    assert "token" not in response.json()
    mobile = await login(client, **{"x-client": "mobile"})
    assert "token" not in mobile.json() and mobile.json()["mfa_required"] is True
