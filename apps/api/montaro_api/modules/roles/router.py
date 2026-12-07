"""Administration of users and roles (admin only)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.roles import service
from montaro_api.modules.roles.schemas import RolesIn, UserOut, UserPage

router = APIRouter(tags=["roles"])

Db = Annotated[Database, Depends(get_db)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


@router.get("/admin/users", response_model=UserPage)
async def list_users(
    db: Db,
    _: Admin,
    page: Annotated[PageParams, Depends(page_params)],
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> UserPage:
    return await service.list_users(db, q, page)


@router.put("/admin/users/{user_id}/roles", response_model=UserOut)
async def put_roles(
    user_id: uuid.UUID, payload: RolesIn, request: Request, db: Db, admin: Admin
) -> UserOut:
    ip = request.client.host if request.client else None
    return await service.replace_roles(db, admin.id, user_id, payload, ip)
