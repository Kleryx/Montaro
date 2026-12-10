"""Photo uploads (presigned PUT), processing status and listing."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import (
    CurrentUser,
    get_current_user,
    get_current_user_optional,
    require_roles,
)
from montaro_api.modules.photos import covers, imports, service, storage_stats
from montaro_api.modules.photos.queue import get_enqueue
from montaro_api.modules.photos.schemas import (
    ApproveImportedIn,
    ApproveImportedOut,
    CompleteIn,
    CompleteOut,
    Cover,
    CoverIn,
    MapPhotos,
    PhotoPage,
    StorageStats,
    TargetType,
    UploadIn,
    UploadOut,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.trust.dependencies import require_trust_quota
from montaro_api.modules.trust.service import TrustQuota

router = APIRouter(tags=["photos"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Quota = Annotated[TrustQuota, Depends(require_trust_quota("photo"))]
Enqueue = Annotated[service.Enqueue, Depends(get_enqueue)]
Editor = Annotated[CurrentUser, Depends(require_roles("editor", "admin"))]
Admin = Annotated[CurrentUser, Depends(require_roles("admin"))]


@router.post("/photos/uploads", response_model=UploadOut, status_code=201)
async def create_upload(payload: UploadIn, db: Db, current: User, quota: Quota) -> UploadOut:
    await service.require_verified(db, current.id)
    upload, url = await service.create_upload(db, current.id, payload, quota)
    return UploadOut(upload_id=upload["_id"], upload_url=url, expires_at=upload["expires_at"])


@router.post("/photos/uploads/{upload_id}/complete", response_model=CompleteOut, status_code=202)
async def complete_upload(
    upload_id: uuid.UUID,
    payload: CompleteIn,
    db: Db,
    current: User,
    enqueue: Enqueue,
    quota: Quota,
) -> CompleteOut:
    await service.require_verified(db, current.id)
    quota.check_links(payload.caption, payload.alt_text)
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


@router.get("/photos/map", response_model=MapPhotos)
async def list_map_photos(
    db: Db,
    bbox: Annotated[str, Query(description="west,south,east,north")],
    limit: Annotated[int, Query(ge=1, le=service.MAP_PHOTOS_MAX)] = 150,
) -> MapPhotos:
    """Visible photos with a position inside a map box, for the "Photos" map layer (#749)."""
    return await service.list_map_photos(db, *_parse_bbox(bbox), limit)


def _parse_bbox(value: str) -> tuple[float, float, float, float]:
    invalid = AppError(
        "validation_error", 422, "The request is not valid.",
        {"fields": [{"field": "bbox", "issue": "invalid"}]},
    )  # fmt: skip
    try:
        west, south, east, north = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise invalid from exc
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90) or east - west > 90:
        raise invalid
    return west, south, east, north


@router.delete("/photos/{photo_id}", status_code=204)
async def delete_photo(photo_id: uuid.UUID, db: Db, current: User) -> Response:
    await service.delete_photo(db, current.id, photo_id)
    return Response(status_code=204)


@router.post("/photos/imported/approve", response_model=ApproveImportedOut)
async def approve_imported(
    payload: ApproveImportedIn, db: Db, editor: Editor
) -> ApproveImportedOut:
    """An editor approves in bulk the imported photos of a trail, a place or an area (#747)."""
    count = await imports.approve_imported(db, payload.target_type, payload.target_id)
    return ApproveImportedOut(approved=count)


@router.put("/trails/{slug}/cover", response_model=Cover)
async def set_trail_cover(slug: str, payload: CoverIn, db: Db, editor: Editor) -> Cover:
    """An editor makes one of the trail's visible photos its cover (#638)."""
    trail = await get_active_trail_by_slug(db, slug)
    return await covers.set_cover(db, trail["_id"], payload.photo_id, editor.id)


@router.delete("/trails/{slug}/cover", response_model=Cover | None)
async def clear_trail_cover(slug: str, db: Db, editor: Editor) -> Cover | None:
    """Back to the automatic cover: the most recent visible photo, or none."""
    trail = await get_active_trail_by_slug(db, slug)
    return await covers.clear_cover(db, trail["_id"])


@router.get("/admin/photos/storage", response_model=StorageStats)
async def photo_storage(db: Db, _: Admin) -> StorageStats:
    """Space taken by photos per source, the number of photos and the growth over 30 days."""
    return await storage_stats.storage_stats(db)
