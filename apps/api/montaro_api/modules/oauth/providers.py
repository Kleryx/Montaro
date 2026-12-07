"""The identity providers: their addresses, the HTTP calls and the ID-token verification.

Nothing here logs tokens, codes or e-mail addresses.
"""

import time
from dataclasses import dataclass
from typing import Any

import httpx
import jwt
import structlog

from montaro_api.core.errors import AppError
from montaro_api.modules.oauth.settings import OAuthSettings

log = structlog.get_logger()

HTTP_TIMEOUT_S = 10.0
JWKS_TTL_S = 3600
# An unknown key id triggers a new download, but at most this often (a forged token must not
# make us hammer the provider).
JWKS_MIN_REFRESH_S = 60
CLIENT_SECRET_TTL_S = 300
PRIVATE_RELAY_DOMAIN = "privaterelay.appleid.com"


@dataclass(frozen=True)
class Provider:
    name: str
    issuers: tuple[str, ...]
    authorize_url: str
    token_url: str
    jwks_url: str
    scope: str


GOOGLE = Provider(
    name="google",
    issuers=("https://accounts.google.com", "accounts.google.com"),
    authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
    token_url="https://oauth2.googleapis.com/token",  # noqa: S106
    jwks_url="https://www.googleapis.com/oauth2/v3/certs",
    scope="openid email profile",
)
APPLE = Provider(
    name="apple",
    issuers=("https://appleid.apple.com",),
    authorize_url="https://appleid.apple.com/auth/authorize",
    token_url="https://appleid.apple.com/auth/token",  # noqa: S106
    jwks_url="https://appleid.apple.com/auth/keys",
    scope="name email",
)
PROVIDERS = {GOOGLE.name: GOOGLE, APPLE.name: APPLE}


@dataclass(frozen=True)
class Identity:
    """What a verified ID token says about the person."""

    subject: str
    email: str | None
    email_verified: bool
    name: str | None
    locale: str | None
    private_relay: bool


def not_configured() -> AppError:
    return AppError("provider_not_configured", 503, "This sign-in provider is not configured.")


def unavailable() -> AppError:
    return AppError("provider_unavailable", 502, "The sign-in provider did not answer.")


def token_invalid() -> AppError:
    return AppError("oauth_token_invalid", 401, "The provider's token is not valid.")


# --- configuration ---------------------------------------------------------------------------


def web_credentials(provider: Provider, settings: OAuthSettings) -> tuple[str, str]:
    """`(client_id, client_secret)` for the web flow, or `503 provider_not_configured`."""
    if provider is GOOGLE:
        if not settings.google_client_id or not settings.google_client_secret:
            raise not_configured()
        return settings.google_client_id, settings.google_client_secret
    if not (
        settings.apple_client_id
        and settings.apple_team_id
        and settings.apple_key_id
        and settings.apple_private_key
    ):
        raise not_configured()
    return settings.apple_client_id, apple_client_secret(settings)


def apple_client_secret(settings: OAuthSettings) -> str:
    """Apple's client secret is a short-lived ES256 JWT signed with the developer key."""
    now = int(time.time())
    claims = {
        "iss": settings.apple_team_id,
        "iat": now,
        "exp": now + CLIENT_SECRET_TTL_S,
        "aud": "https://appleid.apple.com",
        "sub": settings.apple_client_id,
    }
    key = (settings.apple_private_key or "").replace("\\n", "\n")
    try:
        return jwt.encode(claims, key, algorithm="ES256", headers={"kid": settings.apple_key_id})
    except (jwt.PyJWTError, ValueError, TypeError):
        log.error("oauth_apple_key_unusable")
        raise not_configured() from None


def mobile_audiences(provider: Provider, settings: OAuthSettings) -> list[str]:
    """Client IDs an ID token from the mobile apps may be issued for."""
    if provider is GOOGLE:
        ids = [settings.google_client_id, *settings.google_mobile_client_ids]
    else:
        ids = [settings.apple_client_id, *settings.apple_mobile_client_ids]
    audiences = [i for i in ids if i]
    if not audiences:
        raise not_configured()
    return audiences


# --- HTTP ------------------------------------------------------------------------------------


async def fetch_json(url: str) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as http:
            response = await http.get(url)
        response.raise_for_status()
        data = response.json()
    except (httpx.HTTPError, ValueError):
        log.warning("oauth_http_failed", host=httpx.URL(url).host)
        raise unavailable() from None
    if not isinstance(data, dict):
        raise unavailable()
    return data


async def exchange_code(provider: Provider, form: dict[str, str]) -> dict[str, Any]:
    """The token endpoint call. A refused code is the person's problem (401); a provider that
    does not answer, or answers with a server error, is ours to report (502)."""
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as http:
            response = await http.post(provider.token_url, data=form)
    except httpx.HTTPError:
        log.warning("oauth_http_failed", host=httpx.URL(provider.token_url).host)
        raise unavailable() from None
    if response.status_code >= 500:
        raise unavailable()
    if response.status_code != 200:
        raise token_invalid()
    try:
        data = response.json()
    except ValueError:
        raise unavailable() from None
    if not isinstance(data, dict) or not isinstance(data.get("id_token"), str):
        raise token_invalid()
    return data


# --- verification ----------------------------------------------------------------------------

_jwks: dict[str, tuple[float, dict[str, dict[str, Any]]]] = {}


def clear_cache() -> None:
    _jwks.clear()


async def _keys(provider: Provider, *, refresh: bool) -> dict[str, dict[str, Any]]:
    now = time.monotonic()
    cached = _jwks.get(provider.name)
    if cached is not None:
        age = now - cached[0]
        if age < JWKS_TTL_S and not (refresh and age >= JWKS_MIN_REFRESH_S):
            return cached[1]
    document = await fetch_json(provider.jwks_url)
    raw = document.get("keys")
    if not isinstance(raw, list):
        raise unavailable()
    keys = {k["kid"]: k for k in raw if isinstance(k, dict) and isinstance(k.get("kid"), str)}
    _jwks[provider.name] = (now, keys)
    return keys


async def _signing_key(provider: Provider, kid: str) -> Any:
    keys = await _keys(provider, refresh=False)
    if kid not in keys:
        keys = await _keys(provider, refresh=True)
    if kid not in keys:
        raise token_invalid()
    try:
        return jwt.PyJWK(keys[kid]).key
    except jwt.PyJWTError:
        raise token_invalid() from None


async def verify_id_token(
    provider: Provider, token: str, audiences: list[str], nonce: str | None = None
) -> Identity:
    """Checks signature (provider keys), `iss`, `aud`, `exp` and, if given, `nonce`."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise token_invalid() from None
    kid = header.get("kid")
    if header.get("alg") != "RS256" or not isinstance(kid, str):
        raise token_invalid()
    key = await _signing_key(provider, kid)
    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=audiences,
            issuer=list(provider.issuers),
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
    except jwt.PyJWTError:
        raise token_invalid() from None
    if nonce is not None and claims.get("nonce") != nonce:
        raise token_invalid()
    return identity_from(provider, claims)


def _flag(value: Any) -> bool:
    return value is True or (isinstance(value, str) and value.lower() == "true")


def _text(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def identity_from(provider: Provider, claims: dict[str, Any]) -> Identity:
    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject:
        raise token_invalid()
    email = _text(claims.get("email"))
    relay = provider is APPLE and (
        _flag(claims.get("is_private_email"))
        or (email is not None and email.lower().endswith("@" + PRIVATE_RELAY_DOMAIN))
    )
    return Identity(
        subject=subject,
        email=email,
        email_verified=_flag(claims.get("email_verified")),
        name=_text(claims.get("name")),
        locale=_text(claims.get("locale")),
        private_relay=relay,
    )
