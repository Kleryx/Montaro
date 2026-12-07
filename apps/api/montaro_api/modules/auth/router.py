"""/api/v1/auth: register, verify-email, resend-verification, login, logout, me, password."""

import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.audit import ip_prefix
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.redis import redis_client
from montaro_api.core.security import (
    CSRF_COOKIE,
    SESSION_COOKIE,
    CurrentUser,
    get_current_user,
)
from montaro_api.modules.auth import service
from montaro_api.modules.auth.backend import request_token
from montaro_api.modules.auth.schemas import (
    AuthResponse,
    EmailRequest,
    LoginRequest,
    Me,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_MAX_AGE = int(service.SESSION_TTL.total_seconds())
MOBILE_CLIENT = "mobile"

DbDep = Annotated[Database, Depends(get_db)]
RedisDep = Annotated[Redis, Depends(redis_client)]


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def is_mobile(request: Request) -> bool:
    return request.headers.get("x-client", "").strip().lower() == MOBILE_CLIENT


def set_session_cookies(response: Response, token: str) -> None:
    secure = get_settings().montaro_env != "development"
    response.set_cookie(
        SESSION_COOKIE, token, max_age=COOKIE_MAX_AGE, httponly=True, secure=secure, samesite="lax"
    )
    # Readable from JavaScript on purpose: the client echoes it in the X-CSRF-Token header.
    response.set_cookie(
        CSRF_COOKIE,
        secrets.token_urlsafe(32),
        max_age=COOKIE_MAX_AGE,
        httponly=False,
        secure=secure,
        samesite="lax",
    )


async def start_session(
    db: Database, request: Request, response: Response, user: Document
) -> AuthResponse:
    token = await service.create_session(
        db,
        user["_id"],
        request.headers.get("user-agent"),
        ip_prefix(client_ip(request)),
    )
    body = AuthResponse(user=Me(**await service.me(db, user)))
    if is_mobile(request):
        body.token = token  # mobile apps keep the token themselves; no cookie is set
    else:
        set_session_cookies(response, token)
    return body


@router.post("/register", status_code=202)
async def register(body: RegisterRequest, db: DbDep) -> dict[str, str]:
    """Always 202: the answer does not say whether the address already has an account."""
    await service.register(
        db,
        get_settings().web_url,
        str(body.email),
        body.password,
        body.display_name,
        body.locale,
        body.accepted_terms_version,
    )
    return {"status": "accepted"}


@router.post("/verify-email", response_model=AuthResponse, response_model_exclude_unset=True)
async def verify_email(
    body: VerifyEmailRequest, request: Request, response: Response, db: DbDep
) -> AuthResponse:
    user = await service.verify_email(db, body.token)
    return await start_session(db, request, response, user)


@router.post("/resend-verification", status_code=204)
async def resend_verification(body: EmailRequest, db: DbDep, redis: RedisDep) -> Response:
    await service.resend_verification(db, redis, get_settings().web_url, str(body.email))
    return Response(status_code=204)


@router.post("/password/forgot", status_code=204)
async def forgot_password(
    body: EmailRequest, request: Request, db: DbDep, redis: RedisDep
) -> Response:
    """Always 204 (except `429` after 5 requests per hour per IP): no hint about the address."""
    await service.forgot_password(
        db, redis, get_settings().web_url, str(body.email), client_ip(request)
    )
    return Response(status_code=204)


@router.post("/password/reset", status_code=204)
async def reset_password(body: ResetPasswordRequest, db: DbDep) -> Response:
    await service.reset_password(db, body.token, body.password)
    return Response(status_code=204)


@router.post("/login", response_model=AuthResponse, response_model_exclude_unset=True)
async def login(
    body: LoginRequest, request: Request, response: Response, db: DbDep, redis: RedisDep
) -> AuthResponse:
    user = await service.authenticate(db, redis, str(body.email), body.password, client_ip(request))
    return await start_session(db, request, response, user)


@router.post("/logout", status_code=204)
async def logout(request: Request, db: DbDep) -> Response:
    token = request_token(request)
    if token:
        await service.revoke_session(db, token)
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE)
    response.delete_cookie(CSRF_COOKIE)
    return response


@router.get("/me", response_model=Me)
async def me(
    user: Annotated[CurrentUser, Depends(get_current_user)], db: DbDep
) -> dict[str, object]:
    document = await db[m.USERS].find_one({"_id": user.id})
    return await service.me(db, document or {})
