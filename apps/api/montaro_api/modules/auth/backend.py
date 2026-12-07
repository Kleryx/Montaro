"""`session_backend`: finds the current user from the session cookie or a Bearer token."""

from collections.abc import AsyncIterator
from typing import cast

from fastapi import Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import SESSION_COOKIE, CurrentUser
from montaro_api.modules.auth.service import user_from_token


def request_token(request: Request) -> str | None:
    """The session secret: `Authorization: Bearer …` first, then the `montaro_session` cookie."""
    header = request.headers.get("authorization", "")
    scheme, _, value = header.partition(" ")
    if scheme.lower() == "bearer" and value.strip():
        return value.strip()
    return request.cookies.get(SESSION_COOKIE) or None


async def database_for(request: Request) -> tuple[Database, AsyncIterator[Database] | None]:
    """The request's database; honours a `get_db` override (tests) like the routes do."""
    override = request.app.dependency_overrides.get(get_db)
    if override is None:
        iterator: AsyncIterator[Database] = get_db()
    else:
        iterator = cast("AsyncIterator[Database]", override())
    return await iterator.__anext__(), iterator


class AuthSessionBackend:
    async def get_user(self, request: Request) -> CurrentUser | None:
        token = request_token(request)
        if token is None:
            return None
        db, iterator = await database_for(request)
        try:
            user = await user_from_token(db, token)
        finally:
            if iterator is not None:
                await iterator.aclose()  # type: ignore[attr-defined]
        if user is None:
            return None
        return CurrentUser(id=user["_id"], display_name=user["display_name"], locale=user["locale"])


session_backend = AuthSessionBackend()
