"""Verified mountain guides: applications, the admin queue and the public list."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, require_roles
from montaro_api.modules.guide_applications import service
from montaro_api.modules.guide_applications.schemas import (
    AdminApplication,
    AdminApplicationPage,
    AttestationLink,
    CreatedApplication,
    DecisionIn,
    GuideApplicationIn,
    OwnApplication,
    OwnApplicationList,
    Status,
    VerifiedGuidePage,
    VisibilityIn,
)

router = APIRouter(tags=["guide_applications"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/me/guide-applications", response_model=CreatedApplication, status_code=201)
async def create(body: GuideApplicationIn, db: Db, user: User) -> CreatedApplication:
    """Creates the application and a presigned URL for the attestation (PDF, JPEG or PNG)."""
    return await service.create_application(db, user.id, body)


@router.post("/me/guide-applications/{application_id}/complete", response_model=OwnApplication)
async def complete(application_id: uuid.UUID, db: Db, user: User) -> OwnApplication:
    return await service.complete_upload(db, user.id, application_id)


@router.get("/me/guide-applications", response_model=OwnApplicationList)
async def list_own(db: Db, user: User) -> OwnApplicationList:
    return await service.list_own(db, user.id)


@router.patch("/me/guide-applications/{application_id}", response_model=OwnApplication)
async def set_published(
    application_id: uuid.UUID, body: VisibilityIn, db: Db, user: User
) -> OwnApplication:
    return await service.set_published(db, user.id, application_id, body.published)


@router.delete("/me/guide-applications/{application_id}", status_code=204)
async def delete_own(application_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete_own(db, user.id, application_id)
    return Response(status_code=204)


@router.get("/admin/guide-applications", response_model=AdminApplicationPage)
async def list_admin(
    db: Db,
    _: Admin,
    page: Annotated[PageParams, Depends(page_params)],
    status: Annotated[Status | None, Query()] = None,
) -> AdminApplicationPage:
    return await service.list_admin(db, status, page)


@router.get("/admin/guide-applications/{application_id}/attestation", response_model=AttestationLink)
async def attestation(
    application_id: uuid.UUID, request: Request, db: Db, admin: Admin
) -> AttestationLink:
    return await service.attestation_link(db, application_id, admin.id, _ip(request))


@router.post("/admin/guide-applications/{application_id}/approve", response_model=AdminApplication)
async def approve(
    application_id: uuid.UUID, body: DecisionIn, request: Request, db: Db, admin: Admin
) -> AdminApplication:
    """`note` records what the admin verified; without it nothing is approved."""
    return await service.approve(db, application_id, admin.id, body.note, _ip(request))


@router.post("/admin/guide-applications/{application_id}/reject", response_model=AdminApplication)
async def reject(
    application_id: uuid.UUID, body: DecisionIn, request: Request, db: Db, admin: Admin
) -> AdminApplication:
    return await service.reject(db, application_id, admin.id, body.note, _ip(request))


@router.post("/admin/guide-applications/{application_id}/revoke", response_model=AdminApplication)
async def revoke(
    application_id: uuid.UUID, body: DecisionIn, request: Request, db: Db, admin: Admin
) -> AdminApplication:
    return await service.revoke(db, application_id, admin.id, body.note, _ip(request))


@router.get("/verified-guides", response_model=VerifiedGuidePage)
async def list_verified(
    db: Db,
    page: Annotated[PageParams, Depends(page_params)],
    area_id: Annotated[uuid.UUID | None, Query()] = None,
) -> VerifiedGuidePage:
    """Guides an admin verified and who chose to be listed, by name."""
    return await service.list_verified(db, area_id, page)
