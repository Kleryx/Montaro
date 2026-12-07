"""Helpers for the oauth tests: local RSA keys, fake provider endpoints (respx), settings."""

import time
from collections.abc import Iterator
from typing import Any
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
import respx
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import AsyncClient, Response
from jwt.algorithms import RSAAlgorithm
from montaro_api.core.config import get_settings
from montaro_api.modules.oauth import providers
from montaro_api.modules.oauth.settings import get_oauth_settings

GOOGLE_ID = "web-client.apps.googleusercontent.com"
GOOGLE_SECRET = "google-secret"  # noqa: S105
GOOGLE_MOBILE_ID = "mobile-client.apps.googleusercontent.com"
APPLE_ID = "ro.montaro.web"  # the Services ID (web client)
APPLE_BUNDLE_ID = "ro.montaro.app"
GOOGLE_ISS = "https://accounts.google.com"
APPLE_ISS = "https://appleid.apple.com"
WEB_URL = get_settings().web_url.rstrip("/")

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
KID = "test-key-1"


def jwks(*, kid: str = KID, key: rsa.RSAPrivateKey = KEY) -> dict[str, Any]:
    public: dict[str, Any] = RSAAlgorithm.to_jwk(key.public_key(), as_dict=True)  # type: ignore[assignment]
    return {"keys": [{**public, "kid": kid, "alg": "RS256", "use": "sig"}]}


def id_token(
    *,
    iss: str = GOOGLE_ISS,
    aud: str = GOOGLE_ID,
    sub: str = "google-user-1",
    kid: str = KID,
    key: rsa.RSAPrivateKey = KEY,
    expires_in: int = 3600,
    **claims: Any,
) -> str:
    now = int(time.time())
    body = {"iss": iss, "aud": aud, "sub": sub, "iat": now, "exp": now + expires_in, **claims}
    body = {k: v for k, v in body.items() if v is not None}
    return jwt.encode(body, key, algorithm="RS256", headers={"kid": kid})


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Google and Apple configured; the settings and key caches are reset around the test."""
    monkeypatch.setenv("MONTARO_OAUTH_GOOGLE_CLIENT_ID", GOOGLE_ID)
    monkeypatch.setenv("MONTARO_OAUTH_GOOGLE_CLIENT_SECRET", GOOGLE_SECRET)
    monkeypatch.setenv("MONTARO_OAUTH_GOOGLE_MOBILE_CLIENT_IDS", f"{GOOGLE_MOBILE_ID}, other-id")
    monkeypatch.setenv("MONTARO_OAUTH_APPLE_SERVICE_ID", APPLE_ID)
    monkeypatch.setenv("MONTARO_OAUTH_APPLE_TEAM_ID", "TEAM123456")
    monkeypatch.setenv("MONTARO_OAUTH_APPLE_KEY_ID", "KEY1234567")
    monkeypatch.setenv("MONTARO_OAUTH_APPLE_PRIVATE_KEY", APPLE_PRIVATE_KEY)
    monkeypatch.setenv("MONTARO_OAUTH_APPLE_BUNDLE_ID", APPLE_BUNDLE_ID)
    monkeypatch.setenv("MONTARO_OAUTH_TOKEN_KEY", TOKEN_KEY)
    get_oauth_settings.cache_clear()
    providers.clear_cache()
    yield
    get_oauth_settings.cache_clear()
    providers.clear_cache()


@pytest.fixture
def unconfigured(configured: None, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in (
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_MOBILE_CLIENT_IDS",
        "APPLE_SERVICE_ID",
        "APPLE_BUNDLE_ID",
        "APPLE_TEAM_ID",
        "APPLE_KEY_ID",
        "APPLE_PRIVATE_KEY",
        "TOKEN_KEY",
    ):
        monkeypatch.delenv(f"MONTARO_OAUTH_{name}", raising=False)
    get_oauth_settings.cache_clear()
    providers.clear_cache()
    yield
    get_oauth_settings.cache_clear()
    providers.clear_cache()


# A throwaway P-256 key, generated for these tests only.
def _apple_key() -> str:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()


APPLE_PRIVATE_KEY = _apple_key()
TOKEN_KEY = Fernet.generate_key().decode()  # a throwaway key, for these tests only


class FakeProvider:
    """The provider's two endpoints. `token` answers the code exchange."""

    def __init__(self, router: respx.MockRouter, provider: providers.Provider) -> None:
        self.jwks = router.get(provider.jwks_url).respond(json=jwks())
        self.token = router.post(provider.token_url).respond(json={"id_token": "unset"})
        self.revoke = router.post(provider.revoke_url).respond(200) if provider.revoke_url else None

    @property
    def exchanges(self) -> list[dict[str, list[str]]]:
        return [parse_qs(call.request.content.decode()) for call in self.token.calls]

    @property
    def revocations(self) -> list[dict[str, list[str]]]:
        assert self.revoke is not None
        return [parse_qs(call.request.content.decode()) for call in self.revoke.calls]


@pytest.fixture
def google() -> Iterator[FakeProvider]:
    with respx.mock(assert_all_called=False) as router:
        yield FakeProvider(router, providers.GOOGLE)


@pytest.fixture
def apple() -> Iterator[FakeProvider]:
    with respx.mock(assert_all_called=False) as router:
        yield FakeProvider(router, providers.APPLE)


async def begin(client: AsyncClient, provider: str = "google", **query: str) -> tuple[str, str]:
    """Starts the web flow; returns `(state, nonce)` from the provider address."""
    response = await client.get(f"/api/v1/auth/oauth/{provider}/start", params=query)
    assert response.status_code == 302, response.text
    params = parse_qs(urlparse(response.headers["location"]).query)
    return params["state"][0], params["nonce"][0]


def location(response: Response) -> str:
    assert response.status_code == 302, response.text
    return response.headers["location"]


def error_of(response: Response) -> str:
    """The `error` code of a redirect to the login page."""
    target = urlparse(location(response))
    assert f"{target.scheme}://{target.netloc}{target.path}" == f"{WEB_URL}/login", target
    return parse_qs(target.query)["error"][0]
