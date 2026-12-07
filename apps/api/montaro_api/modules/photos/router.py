"""Photo uploads (presigned PUT), processing status and listing."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.photos import service
from montaro_api.modules.photos.queue import get_enqueue
from montaro_api.modules.photos.schemas import (
    CompleteIn,
    CompleteOut,
    PhotoPage,
    TargetType,
    UploadIn,
    UploadOut,
)

router = APIRouter(tags=["photos"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Enqueue = Annotated[service.Enqueue, Depends(get_enqueue)]


@router.post("/photos/uploads", response_model=UploadOut, status_code=201)
async def create_upload(payload: UploadIn, db: Db, current: User) -> UploadOut:
    await service.require_verified(db, current.id)
    upload, url = await service.create_upload(db, current.id, payload)
    return UploadOut(upload_id=upload["_id"], upload_url=url, expires_at=upload["expires_at"])


@router.post("/photos/uploads/{upload_id}/complete", response_model=CompleteOut, status_code=202)
async def complete_upload(
    upload_id: uuid.UUID, payload: CompleteIn, db: Db, current: User, enqueue: Enqueue
) -> CompleteOut:
    await service.require_verified(db, current.id)
    photo = await service.complete_upload(db, current.id, upload_id, payload, enqueue)
    return CompleteOut(photo_id=photo["_id"])


@router.get("/photos", response_model=PhotoPage)
async def list_photos(
    db: Db,
    page: Annotated[PageParams, Depends(page_params)],
    viewer: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
    target_type: Annotated[TargetType, Query()],
    target_id: Annotated[uuid.UUID, Query()],
) -> PhotoPage:
    return await service.list_photos(
        db, target_type, target_id, page, viewer.id if viewer else None
    )


@router.delete("/photos/{photo_id}", status_code=204)
async def delete_photo(photo_id: uuid.UUID, db: Db, current: User) -> Response:
    await service.delete_photo(db, current.id, photo_id)
    return Response(status_code=204)
