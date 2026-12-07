"""Searching users and replacing their roles."""

import re
import uuid
from datetime import datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, encode_cursor
from montaro_api.modules.roles.schemas import RoleGrant, RolesIn, Scope, UserOut, UserPage

# role -> required scope type; roles not listed here are global.
REQUIRED_SCOPE = {"park_admin": "area", "hut_keeper": "poi"}
SCOPE_COLLECTION = {"area": m.AREAS, "poi": m.POIS}

RoleKey = tuple[str, str | None, uuid.UUID | None]


def _key(grant: RoleGrant) -> RoleKey:
    scope = grant.scope
    return (grant.role, scope.type if scope else None, scope.id if scope else None)


def _grant(doc: Document) -> RoleGrant:
    scope = (
        Scope(type=doc["scope_type"], id=doc["scope_id"]) if doc["scope_type"] is not None else None
    )
    return RoleGrant(role=doc["role"], scope=scope)


def _audit_form(grants: list[RoleGrant]) -> list[dict[str, Any]]:
    return [
        {
            "role": g.role,
            "scope": {"type": g.scope.type, "id": str(g.scope.id)} if g.scope else None,
        }
        for g in sorted(grants, key=lambda g: (g.role, str(g.scope.id) if g.scope else ""))
    ]


def _invalid_scope(role: str, why: str) -> AppError:
    return AppError("invalid_scope", 422, f"Invalid scope for role {role}: {why}.")


async def validate(db: Database, grants: list[RoleGrant]) -> list[RoleGrant]:
    """Check scopes and drop duplicates; raises `invalid_scope`."""
    unique: dict[RoleKey, RoleGrant] = {}
    for grant in grants:
        required = REQUIRED_SCOPE.get(grant.role)
        scope = grant.scope
        if required is None and scope is not None:
            raise _invalid_scope(grant.role, "this role is global")
        if required is not None:
            if scope is None or scope.type != required:
                raise _invalid_scope(grant.role, f"a scope of type {required} is required")
            if await db[SCOPE_COLLECTION[required]].find_one({"_id": scope.id}, {"_id": 1}) is None:
                raise _invalid_scope(grant.role, f"the {required} does not exist")
        unique.setdefault(_key(grant), grant)
    return list(unique.values())


async def roles_of(db: Database, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[RoleGrant]]:
    found: dict[uuid.UUID, list[RoleGrant]] = {u: [] for u in user_ids}
    async for doc in db[m.USER_ROLES].find({"user_id": {"$in": user_ids}}).sort("granted_at", 1):
        found[doc["user_id"]].append(_grant(doc))
    return found


def to_user(doc: Document, roles: list[RoleGrant]) -> UserOut:
    return UserOut(
        id=doc["_id"],
        email=doc["email"],
        display_name=doc["display_name"],
        created_at=doc["created_at"],
        roles=roles,
        banned_until=doc.get("banned_until"),
    )


def _after(cursor_k: Any, cursor_id: str) -> dict[str, Any]:
    invalid = AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "cursor", "issue": "invalid"}]},
    )  # fmt: skip
    try:
        when = datetime.fromtimestamp(int(cursor_k) / 1000, tz=m.now().tzinfo)
        last = uuid.UUID(cursor_id)
    except (TypeError, ValueError, OverflowError, OSError) as exc:
        raise invalid from exc
    return {"$or": [{"created_at": {"$lt": when}}, {"created_at": when, "_id": {"$lt": last}}]}


async def list_users(db: Database, q: str | None, page: PageParams) -> UserPage:
    """Users, newest first; `q` matches part of the e-mail or the name, ignoring case."""
    query: dict[str, Any] = {"deleted_at": None}
    if q and q.strip():
        pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"email": pattern}, {"display_name": pattern}]
    if page.cursor is not None:
        query = {"$and": [query, _after(page.cursor.k, page.cursor.id)]}
    docs = [
        d
        async for d in db[m.USERS]
        .find(query)
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    more = len(docs) > page.limit
    docs = docs[: page.limit]
    roles = await roles_of(db, [d["_id"] for d in docs])
    next_cursor = (
        encode_cursor(int(docs[-1]["created_at"].timestamp() * 1000), docs[-1]["_id"])
        if more
        else None
    )
    return UserPage(items=[to_user(d, roles[d["_id"]]) for d in docs], next_cursor=next_cursor)


async def replace_roles(
    db: Database,
    actor_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: RolesIn,
    ip: str | None,
) -> UserOut:
    user = await db[m.USERS].find_one({"_id": user_id, "deleted_at": None})
    if user is None:
        raise AppError("not_found", 404, "User not found.")
    wanted = await validate(db, payload.roles)
    before = (await roles_of(db, [user_id]))[user_id]
    if (
        user_id == actor_id
        and any(g.role == "admin" for g in before)
        and not any(g.role == "admin" for g in wanted)
    ):
        raise AppError("cannot_remove_own_admin", 422, "You cannot remove your own admin role.")

    have = {_key(g) for g in before}
    want = {_key(g) for g in wanted}
    for role, scope_type, scope_id in have - want:
        await db[m.USER_ROLES].delete_many(
            {"user_id": user_id, "role": role, "scope_type": scope_type, "scope_id": scope_id}
        )
    for role, scope_type, scope_id in sorted(want - have, key=str):
        await db[m.USER_ROLES].insert_one(
            m.new_document(
                m.USER_ROLES, user_id=user_id, role=role, scope_type=scope_type, scope_id=scope_id
            )
        )
    after = (await roles_of(db, [user_id]))[user_id]
    if have != want:
        await record_audit(
            db, actor_id, "roles.update", "user", str(user_id),
            {"roles": _audit_form(before)}, {"roles": _audit_form(after)}, ip,
        )  # fmt: skip
    return to_user(user, after)


async def grant_role(
    db: Database, email: str, role: str, scope: Scope | None = None
) -> tuple[Document, bool]:
    """Used by the CLI: add one role to the user with this e-mail. Returns (user, changed)."""
    user = await db[m.USERS].find_one({"email_lower": email.strip().lower(), "deleted_at": None})
    if user is None:
        raise AppError("not_found", 404, "No user with this e-mail.")
    grant = (await validate(db, [RoleGrant(role=role, scope=scope)]))[0]  # type: ignore[arg-type]
    before = (await roles_of(db, [user["_id"]]))[user["_id"]]
    if _key(grant) in {_key(g) for g in before}:
        return user, False
    await db[m.USER_ROLES].insert_one(
        m.new_document(
            m.USER_ROLES,
            user_id=user["_id"],
            role=grant.role,
            scope_type=grant.scope.type if grant.scope else None,
            scope_id=grant.scope.id if grant.scope else None,
        )
    )
    after = [*before, grant]
    await record_audit(
        db, None, "roles.grant", "user", str(user["_id"]),
        {"roles": _audit_form(before)}, {"roles": _audit_form(after), "source": "cli"}, None,
    )  # fmt: skip
    return user, True
