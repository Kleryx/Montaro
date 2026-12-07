"""/api/v1/auth/oauth: Google and Apple, for the web (redirects) and the mobile apps (tokens)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Form, Query, Request, Response
from fastapi.responses import RedirectResponse
from redis.asyncio import Redis

from montaro_api.core.audit import ip_prefix
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.redis import redis_client
from montaro_api.modules.auth import service as auth
from montaro_api.modules.auth.router import client_ip, set_session_cookies
from montaro_api.modules.auth.schemas import Me
from montaro_api.modules.oauth import providers, service
from montaro_api.modules.oauth.providers import Provider
from montaro_api.modules.oauth.schemas import (
    AppleTokenRequest,
    GoogleTokenRequest,
    TokenResponse,
)
from montaro_api.modules.oauth.settings import get_oauth_settings

router = APIRouter(prefix="/auth/oauth", tags=["oauth"])

STATE_COOKIE = "montaro_oauth_state"
STATE_COOKIE_PATH = "/api/v1/auth/oauth"

DbDep = Annotated[Database, Depends(get_db)]
RedisDep = Annotated[Redis, Depends(redis_client)]
NextQuery = Annotated[str | None, Query(max_length=2000)]
TermsQuery = Annotated[str | None, Query(max_length=32, pattern=r"^[0-9A-Za-z._-]+$")]


def _set_state_cookie(response: Response, provider: Provider, state: str) -> None:
    # Apple answers with a cross-site POST, which only carries a SameSite=None cookie.
    apple = provider is providers.APPLE
    response.set_cookie(
        STATE_COOKIE,
        state,
        max_age=service.STATE_TTL_S,
        path=STATE_COOKIE_PATH,
        httponly=True,
        secure=apple or get_settings().montaro_env != "development",
        samesite="none" if apple else "lax",
    )


def _clear_state_cookie(response: Response) -> None:
    response.delete_cookie(STATE_COOKIE, path=STATE_COOKIE_PATH)


async def _start(
    request: Request, redis: Redis, provider: Provider, next_path: str | None, terms: str | None
) -> Response:
    started = await service.start(
        redis,
        provider,
        get_oauth_settings(),
        str(request.base_url),
        next_path,
        terms,
    )
    response = RedirectResponse(started.url, status_code=302)
    _set_state_cookie(response, provider, started.state)
    return response


async def _callback(
    request: Request,
    db: Database,
    redis: Redis,
    provider: Provider,
    *,
    code: str | None,
    state: str | None,
    error: str | None,
    apple_user: str | None = None,
) -> Response:
    web_url = get_settings().web_url
    try:
        finished = await service.finish_web(
            db,
            redis,
            provider,
            get_oauth_settings(),
            code=code,
            state=state,
            bound_state=request.cookies.get(STATE_COOKIE),
            provider_error=error,
            apple_user=apple_user,
        )
    except AppError as exc:
        response = RedirectResponse(service.login_error_url(web_url, exc.code), status_code=302)
        _clear_state_cookie(response)
        return response
    token = await auth.create_session(
        db,
        finished.user["_id"],
        request.headers.get("user-agent"),
        ip_prefix(client_ip(request)),
    )
    response = RedirectResponse(f"{web_url.rstrip('/')}{finished.next_path}", status_code=302)
    set_session_cookies(response, token)
    _clear_state_cookie(response)
    return response


async def _mobile(
    request: Request, db: Database, provider: Provider, token: str, full_name: str | None
) -> TokenResponse:
    user = await service.finish_mobile(db, provider, get_oauth_settings(), token, full_name)
    session = await auth.create_session(
        db,
        user["_id"],
        request.headers.get("user-agent"),
        ip_prefix(client_ip(request)),
    )
    return TokenResponse(user=Me(**await auth.me(db, user)), token=session)


# --- Google ----------------------------------------------------------------------------------


@router.get("/google/start", status_code=302)
async def google_start(
    request: Request,
    redis: RedisDep,
    next: NextQuery = None,  # noqa: A002
    terms_version: TermsQuery = None,
) -> Response:
    return await _start(request, redis, providers.GOOGLE, next, terms_version)


@router.get("/google/callback", status_code=302)
async def google_callback(
    request: Request,
    db: DbDep,
    redis: RedisDep,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> Response:
    return await _callback(
        request, db, redis, providers.GOOGLE, code=code, state=state, error=error
    )


@router.post("/google/token")
async def google_token(body: GoogleTokenRequest, request: Request, db: DbDep) -> TokenResponse:
    return await _mobile(request, db, providers.GOOGLE, body.id_token, None)


# --- Apple -----------------------------------------------------------------------------------


@router.get("/apple/start", status_code=302)
async def apple_start(
    request: Request,
    redis: RedisDep,
    next: NextQuery = None,  # noqa: A002
    terms_version: TermsQuery = None,
) -> Response:
    return await _start(request, redis, providers.APPLE, next, terms_version)


@router.post("/apple/callback", status_code=302)
async def apple_callback(
    request: Request,
    db: DbDep,
    redis: RedisDep,
    code: Annotated[str | None, Form()] = None,
    state: Annotated[str | None, Form()] = None,
    error: Annotated[str | None, Form()] = None,
    user: Annotated[str | None, Form()] = None,
) -> Response:
    return await _callback(
        request, db, redis, providers.APPLE, code=code, state=state, error=error, apple_user=user
    )


@router.post("/apple/token")
async def apple_token(body: AppleTokenRequest, request: Request, db: DbDep) -> TokenResponse:
    return await _mobile(request, db, providers.APPLE, body.identity_token, body.full_name)
