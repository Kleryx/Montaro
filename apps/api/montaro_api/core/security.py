"""Current user, roles and CSRF.

The session backend is pluggable: `montaro_api.modules.auth.backend.session_backend` is used when
that module exists, otherwise every request is anonymous.
"""

import importlib
import secrets
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Protocol

from fastapi import Depends, Request
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from montaro_api.core.db import get_session
from montaro_api.core.errors import AppError
from montaro_api.core.models import UserRole

SESSION_COOKIE = "montaro_session"
CSRF_COOKIE = "montaro_csrf"
CSRF_HEADER = "X-CSRF-Token"
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
AUTH_BACKEND_MODULE = "montaro_api.modules.auth.backend"


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    display_name: str = ""
    locale: str = "ro"


class SessionBackend(Protocol):
    async def get_user(self, request: Request) -> CurrentUser | None: ...


class NullSessionBackend:
    """No authentication configured: everyone is anonymous."""

    async def get_user(self, request: Request) -> CurrentUser | None:
        return None


def load_session_backend() -> SessionBackend:
    try:
        module = importlib.import_module(AUTH_BACKEND_MODULE)
    except ModuleNotFoundError as exc:
        if exc.name in (AUTH_BACKEND_MODULE, AUTH_BACKEND_MODULE.rsplit(".", 1)[0]):
            return NullSessionBackend()
        raise
    backend: SessionBackend = module.session_backend
    return backend


async def get_current_user_optional(request: Request) -> CurrentUser | None:
    backend: SessionBackend = request.app.state.session_backend
    return await backend.get_user(request)


async def get_current_user(
    user: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
) -> CurrentUser:
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    return user


def require_roles(
    *roles: str, scope: tuple[str, uuid.UUID] | None = None
) -> Callable[..., Awaitable[CurrentUser]]:
    """Dependency: the user holds one of `roles` globally, or on `scope` when it is given."""

    async def dependency(
        user: Annotated[CurrentUser, Depends(get_current_user)],
        session: Annotated[AsyncSession, Depends(get_session)],
    ) -> CurrentUser:
        query = select(UserRole.id).where(UserRole.user_id == user.id, UserRole.role.in_(roles))
        if scope is None:
            query = query.where(UserRole.scope_type.is_(None))
        else:
            query = query.where(
                or_(
                    UserRole.scope_type.is_(None),
                    and_(UserRole.scope_type == scope[0], UserRole.scope_id == scope[1]),
                )
            )
        if (await session.execute(query.limit(1))).first() is None:
            raise AppError("forbidden", 403, "You do not have permission for this action.")
        return user

    return dependency


async def csrf_protect(request: Request) -> None:
    """Cookie-authenticated unsafe requests must echo the CSRF cookie in the X-CSRF-Token header."""
    if request.method not in UNSAFE_METHODS or SESSION_COOKIE not in request.cookies:
        return
    header = request.headers.get(CSRF_HEADER, "")
    cookie = request.cookies.get(CSRF_COOKIE, "")
    if not header or not cookie or not secrets.compare_digest(header, cookie):
        raise AppError("csrf_failed", 403, "CSRF token missing or invalid.")
