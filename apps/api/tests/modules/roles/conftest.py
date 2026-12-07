import uuid
from collections.abc import Awaitable, Callable

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser
from tests.factories import user_factory

Login = Callable[..., Awaitable[CurrentUser]]


async def admin(db: Database, login_as: Login) -> Document:
    user = await user_factory(db, email="admin@exemplu.ro", display_name="Admin")
    await login_as(user, roles=["admin"])
    return user


async def roles_in_db(
    db: Database, user_id: uuid.UUID
) -> list[tuple[str, str | None, uuid.UUID | None]]:
    return [
        (r["role"], r["scope_type"], r["scope_id"])
        async for r in db[m.USER_ROLES].find({"user_id": user_id}).sort("role", 1)
    ]


async def audit_roles(db: Database) -> list[Document]:
    return [
        e
        async for e in db[m.AUDIT_LOG]
        .find({"action": {"$regex": "^roles\\."}})
        .sort("created_at", 1)
    ]
