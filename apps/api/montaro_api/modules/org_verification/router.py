"""Organization verification: the user's requests and the admin queue."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, require_roles
from montaro_api.modules.org_verification import service
from montaro_api.modules.org_verification.schemas import (
    AdminOrgRequestOut,
    AdminOrgRequestPage,
    OrgRequestIn,
    OrgRequestList,
    OrgRequestOut,
    RejectIn,
    Status,
)

router = APIRouter(tags=["org_verification"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/me/organization-requests", response_model=OrgRequestOut, status_code=201)
async def create(payload: OrgRequestIn, db: Db, current: User) -> OrgRequestOut:
    return await service.create_request(db, current.id, payload)


@router.get("/me/organization-requests", response_model=OrgRequestList)
async def list_own(db: Db, current: User) -> OrgRequestList:
    return await service.list_own(db, current.id)


@router.get("/admin/organization-requests", response_model=AdminOrgRequestPage)
async def list_admin(
    db: Db,
    _: Admin,
    page: Annotated[PageParams, Depends(page_params)],
    status: Annotated[Status | None, Query()] = None,
) -> AdminOrgRequestPage:
    return await service.list_admin(db, status, page)


@router.post("/admin/organization-requests/{request_id}/approve", response_model=AdminOrgRequestOut)
async def approve(
    request_id: uuid.UUID, request: Request, db: Db, admin: Admin
) -> AdminOrgRequestOut:
    return await service.approve(db, request_id, admin.id, _ip(request))


@router.post("/admin/organization-requests/{request_id}/reject", response_model=AdminOrgRequestOut)
async def reject(
    request_id: uuid.UUID, payload: RejectIn, request: Request, db: Db, admin: Admin
) -> AdminOrgRequestOut:
    return await service.reject(db, request_id, admin.id, payload.note, _ip(request))
