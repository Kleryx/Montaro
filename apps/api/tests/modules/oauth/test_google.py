"""Google sign-in: web flow (start → callback) and mobile tokens. Google is always mocked."""

import uuid
from datetime import timedelta
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from factories import user_factory
from httpx import AsyncClient, Response
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.auth.schema import EMAIL_TOKENS, TOKEN_PURPOSES
from montaro_api.modules.oauth import providers
from montaro_api.modules.oauth.schema import OAUTH_IDENTITIES

from .conftest import (
    GOOGLE_ID,
    GOOGLE_ISS,
    GOOGLE_MOBILE_ID,
    KID,
    OTHER_KEY,
    WEB_URL,
    FakeProvider,
    begin,
    error_of,
    id_token,
    jwks,
    location,
)

START = "/api/v1/auth/oauth/google/start"
CALLBACK = "/api/v1/auth/oauth/google/callback"
TOKEN = "/api/v1/auth/oauth/google/token"  # noqa: S105
ME = "/api/v1/auth/me"

pytestmark = pytest.mark.usefixtures("configured")


@pytest.fixture(autouse=True)
def _services(db: Database, fake_redis: Any) -> None:
    """These tests need the database and Redis (faked)."""


async def finish(
    client: AsyncClient,
    google: FakeProvider,
    *,
    next_path: str | None = None,
    terms: str | None = None,
    **claims: Any,
) -> Response:
    """A full web flow: start, then the callback with a token carrying `claims`."""
    query = {k: v for k, v in {"next": next_path, "terms_version": terms}.items() if v}
    state, nonce = await begin(client, **query)
    defaults: dict[str, Any] = {
        "email": "ana@exemplu.ro",
        "email_verified": True,
        "name": "Ana Pop",
        "locale": "en",
        "nonce": nonce,
    }
    google.token.respond(json={"id_token": id_token(**{**defaults, **claims})})
    return await client.get(CALLBACK, params={"code": "auth-code", "state": state})


async def identities(db: Database) -> list[dict[str, Any]]:
    return await db[OAUTH_IDENTITIES].find({}).to_list(None)


# --- web flow ------------------------------------------------------------------------------


async def test_start_redirects_to_google_with_pkce(client: AsyncClient) -> None:
    response = await client.get(START)
    target = urlparse(location(response))
    params = parse_qs(target.query)
    assert f"{target.scheme}://{target.netloc}{target.path}" == (
        "https://accounts.google.com/o/oauth2/v2/auth"
    )
    assert params["client_id"] == [GOOGLE_ID]
    assert params["scope"] == ["openid email profile"]
    assert params["code_challenge_method"] == ["S256"]
    assert params["response_type"] == ["code"]
    assert params["redirect_uri"] == ["http://test/api/v1/auth/oauth/google/callback"]
    assert "montaro_oauth_state" in response.headers["set-cookie"]


async def test_full_web_flow_creates_account_and_session(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    response = await finish(client, google, next_path="/trasee?x=1", terms="2026-12")
    assert location(response) == f"{WEB_URL}/trasee?x=1"

    exchange = google.exchanges[0]
    assert exchange["grant_type"] == ["authorization_code"]
    assert exchange["client_secret"] == ["google-secret"]
    assert exchange["code"] == ["auth-code"]
    assert exchange["code_verifier"]

    me = (await client.get(ME)).json()
    assert me["email"] == "ana@exemplu.ro"
    assert me["display_name"] == "Ana Pop"
    assert me["locale"] == "en"

    user = await db[m.USERS].find_one({"email_lower": "ana@exemplu.ro"})
    assert user is not None
    assert user["email_verified_at"] is not None
    assert user["terms_version"] == "2026-12"
    assert "password_hash" not in user
    linked = await identities(db)
    assert [(i["provider"], i["subject"], i["user_id"]) for i in linked] == [
        ("google", "google-user-1", user["_id"])
    ]


async def test_returning_identity_uses_the_same_account(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    await finish(client, google)
    client.cookies.clear()
    await finish(client, google, email="changed@exemplu.ro")
    assert await db[m.USERS].count_documents({}) == 1
    assert len(await identities(db)) == 1
    assert (await client.get(ME)).json()["email"] == "ana@exemplu.ro"


@pytest.mark.parametrize("bad_next", ["https://rau.example/x", "//rau.example", "/\\rau", "x"])
async def test_absolute_next_becomes_root(
    client: AsyncClient, google: FakeProvider, bad_next: str
) -> None:
    response = await finish(client, google, next_path=bad_next)
    assert location(response) == f"{WEB_URL}/"


async def test_wrong_state_is_rejected(client: AsyncClient, google: FakeProvider) -> None:
    await begin(client)
    response = await client.get(CALLBACK, params={"code": "c", "state": "not-the-state"})
    assert error_of(response) == "oauth_state_invalid"
    assert not google.token.called


async def test_missing_state_is_rejected(client: AsyncClient, google: FakeProvider) -> None:
    response = await client.get(CALLBACK, params={"code": "c"})
    assert error_of(response) == "oauth_state_invalid"
    assert not google.token.called


async def test_state_without_the_browser_cookie_is_rejected(
    client: AsyncClient, google: FakeProvider
) -> None:
    state, _ = await begin(client)
    client.cookies.clear()  # another browser finishes the flow (login CSRF)
    response = await client.get(CALLBACK, params={"code": "c", "state": state})
    assert error_of(response) == "oauth_state_invalid"
    assert not google.token.called


async def test_state_is_single_use(client: AsyncClient, google: FakeProvider) -> None:
    state, nonce = await begin(client)
    google.token.respond(
        json={"id_token": id_token(email="ana@exemplu.ro", email_verified=True, nonce=nonce)}
    )
    params = {"code": "c", "state": state}
    assert (await client.get(CALLBACK, params=params)).status_code == 302
    client.cookies.set("montaro_oauth_state", state, path="/api/v1/auth/oauth")
    assert error_of(await client.get(CALLBACK, params=params)) == "oauth_state_invalid"


async def test_provider_error_is_a_failed_sign_in(
    client: AsyncClient, google: FakeProvider
) -> None:
    state, _ = await begin(client)
    response = await client.get(CALLBACK, params={"error": "access_denied", "state": state})
    assert error_of(response) == "oauth_state_invalid"
    assert not google.token.called


async def test_wrong_nonce_is_rejected(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    response = await finish(client, google, nonce="another-nonce")
    assert error_of(response) == "oauth_token_invalid"
    assert await db[m.USERS].count_documents({}) == 0


async def test_refused_code_is_a_token_error(client: AsyncClient, google: FakeProvider) -> None:
    state, _ = await begin(client)
    google.token.respond(400, json={"error": "invalid_grant"})
    response = await client.get(CALLBACK, params={"code": "stale", "state": state})
    assert error_of(response) == "oauth_token_invalid"


async def test_google_down_is_not_a_false_success(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    state, _ = await begin(client)
    google.token.respond(503)
    response = await client.get(CALLBACK, params={"code": "c", "state": state})
    assert error_of(response) == "provider_unavailable"
    assert (await client.get(ME)).status_code == 401
    assert await db[m.USERS].count_documents({}) == 0


# --- e-mail and account linking ------------------------------------------------------------


async def test_verified_email_links_the_existing_account(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    existing = await user_factory(db, email="ana@exemplu.ro", email_verified_at=m.now())
    await finish(client, google)
    assert await db[m.USERS].count_documents({}) == 1
    linked = await identities(db)
    assert [i["user_id"] for i in linked] == [existing["_id"]]
    assert (await client.get(ME)).json()["id"] == str(existing["_id"])


async def test_existing_email_is_matched_case_insensitively(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    existing = await user_factory(db, email="Ana@Exemplu.ro", email_verified_at=m.now())
    await finish(client, google, email="ana@exemplu.ro")
    assert [i["user_id"] for i in await identities(db)] == [existing["_id"]]


async def test_unverified_google_email_does_not_link(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    existing = await user_factory(db, email="ana@exemplu.ro", email_verified_at=m.now())
    response = await finish(client, google, email_verified=False)
    assert error_of(response) == "oauth_email_missing"
    assert await identities(db) == []
    assert (await client.get(ME)).status_code == 401
    assert (await db[m.USERS].find_one({"_id": existing["_id"]})) is not None


async def test_missing_email_is_rejected(client: AsyncClient, google: FakeProvider) -> None:
    response = await finish(client, google, email=None)
    assert error_of(response) == "oauth_email_missing"


async def test_linking_an_unverified_account_takes_it_over(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    squatter = await user_factory(
        db,
        email="ana@exemplu.ro",
        password_hash="argon2-hash",  # noqa: S106, email_verified_at=None
    )
    pending = uuid.uuid4()
    await db[EMAIL_TOKENS].insert_one(
        {
            "_id": pending,
            "user_id": squatter["_id"],
            "purpose": TOKEN_PURPOSES[0],
            "token_hash": "hash",
            "expires_at": m.now() + timedelta(hours=1),
            "used_at": None,
        }
    )
    await finish(client, google)
    user = await db[m.USERS].find_one({"_id": squatter["_id"]})
    assert user is not None
    assert user["email_verified_at"] is not None
    assert "password_hash" not in user
    token = await db[EMAIL_TOKENS].find_one({"_id": pending})
    assert token is not None
    assert token["used_at"] is not None


async def test_banned_user_cannot_sign_in(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    await finish(client, google)
    client.cookies.clear()
    await db[m.USERS].update_one(
        {"email_lower": "ana@exemplu.ro"}, {"$set": {"banned_at": m.now()}}
    )
    response = await finish(client, google)
    assert response.status_code == 302
    assert (await client.get(ME)).status_code == 401


async def test_display_name_falls_back_to_the_email(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    await finish(client, google, name=None, email="maria.ionescu@exemplu.ro")
    user = await db[m.USERS].find_one({"email_lower": "maria.ionescu@exemplu.ro"})
    assert user is not None
    assert user["display_name"] == "maria.ionescu"


async def test_unknown_locale_defaults_to_romanian(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    await finish(client, google, locale="de-DE")
    user = await db[m.USERS].find_one({"email_lower": "ana@exemplu.ro"})
    assert user is not None
    assert user["locale"] == "ro"


# --- token verification --------------------------------------------------------------------


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "someone-elses-client"},
        {"iss": "https://evil.example"},
        {"expires_in": -120},
        {"kid": "unknown-kid"},
        {"sub": None},
    ],
    ids=["audience", "issuer", "expired", "unknown-kid", "no-subject"],
)
async def test_web_flow_rejects_bad_tokens(
    client: AsyncClient, google: FakeProvider, db: Database, claims: dict[str, Any]
) -> None:
    response = await finish(client, google, **claims)
    assert error_of(response) == "oauth_token_invalid"
    assert await db[m.USERS].count_documents({}) == 0


async def test_token_signed_with_another_key_is_rejected(
    client: AsyncClient, google: FakeProvider
) -> None:
    response = await finish(client, google, key=OTHER_KEY)
    assert error_of(response) == "oauth_token_invalid"


async def test_key_rotation_refetches_the_key_set(
    client: AsyncClient, google: FakeProvider, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(providers, "JWKS_MIN_REFRESH_S", 0)
    google.jwks.respond(json=jwks(kid="old"))
    await client.post(TOKEN, json={"id_token": id_token(kid="old", aud=GOOGLE_MOBILE_ID)})
    google.jwks.respond(json=jwks(kid=KID))
    response = await client.post(TOKEN, json={"id_token": id_token(aud=GOOGLE_MOBILE_ID)})
    assert response.status_code == 200


# --- mobile --------------------------------------------------------------------------------


def mobile_token(**kw: Any) -> dict[str, str]:
    claims: dict[str, Any] = {
        "aud": GOOGLE_MOBILE_ID,
        "email": "ana@exemplu.ro",
        "email_verified": True,
        "name": "Ana Pop",
        **kw,
    }
    return {"id_token": id_token(**claims)}


async def test_mobile_token_signs_in(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    response = await client.post(TOKEN, json=mobile_token())
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["user"]["email"] == "ana@exemplu.ro"
    assert body["token"]
    assert len(await identities(db)) == 1
    assert not google.token.called


async def test_mobile_token_accepts_the_web_client_id(
    client: AsyncClient, google: FakeProvider
) -> None:
    response = await client.post(TOKEN, json=mobile_token(aud=GOOGLE_ID))
    assert response.status_code == 200


async def test_mobile_token_with_wrong_audience_is_401(
    client: AsyncClient, google: FakeProvider, db: Database
) -> None:
    response = await client.post(TOKEN, json=mobile_token(aud="someone-elses-client"))
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "oauth_token_invalid"
    assert await db[m.USERS].count_documents({}) == 0


async def test_mobile_token_unverified_email_is_422(
    client: AsyncClient, google: FakeProvider
) -> None:
    response = await client.post(TOKEN, json=mobile_token(email_verified=False))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "oauth_email_missing"


async def test_mobile_token_malformed_is_401(client: AsyncClient, google: FakeProvider) -> None:
    response = await client.post(TOKEN, json={"id_token": "not.a.jwt"})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "oauth_token_invalid"


async def test_mobile_google_keys_unavailable_is_502(
    client: AsyncClient, google: FakeProvider
) -> None:
    google.jwks.respond(500)
    response = await client.post(TOKEN, json=mobile_token())
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_unavailable"


async def test_issuer_without_scheme_is_accepted(client: AsyncClient, google: FakeProvider) -> None:
    assert GOOGLE_ISS.startswith("https://")
    response = await client.post(TOKEN, json=mobile_token(iss="accounts.google.com"))
    assert response.status_code == 200


# --- not configured ------------------------------------------------------------------------


@pytest.mark.usefixtures("unconfigured")
class TestNotConfigured:
    async def test_start(self, client: AsyncClient) -> None:
        response = await client.get(START)
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "provider_not_configured"

    async def test_callback(self, client: AsyncClient) -> None:
        state, _ = "s", ""
        client.cookies.set("montaro_oauth_state", state, path="/api/v1/auth/oauth")
        response = await client.get(CALLBACK, params={"code": "c", "state": state})
        assert response.status_code == 302
        assert error_of(response) == "oauth_state_invalid"

    async def test_mobile_token(self, client: AsyncClient) -> None:
        response = await client.post(TOKEN, json={"id_token": "x.y.z"})
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "provider_not_configured"
