"""Public bulletins of a trail and the editors' endpoints (`/admin/avalanche-bulletins`)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, require_roles
from montaro_api.modules.avalanche import service
from montaro_api.modules.avalanche.schemas import (
    BulletinIn,
    BulletinList,
    BulletinOut,
    BulletinPatch,
    AvalancheMap,
    TrailAvalanche,
)
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(tags=["avalanche"])

Db = Annotated[Database, Depends(get_db)]
Editor = Annotated[CurrentUser, Depends(require_roles("editor", "admin"))]


@router.get(
    "/trails/{slug}/avalanche",
    response_model=TrailAvalanche,
    responses={404: {"description": "not_found"}, 410: {"description": "trail_retired"}},
)
async def trail_avalanche(
    slug: str,
    db: Db,
    header_locale: Annotated[str, Depends(request_locale)],
    locale: Annotated[Literal["ro", "en"] | None, Query(description="Language of `note`")] = None,
) -> TrailAvalanche:
    """Active official bulletins for the areas the trail crosses; an empty list when none.

    The language of `note` is `locale` when given (the web page language), else `Accept-Language`.
    """
    trail = await get_active_trail_by_slug(db, slug)
    return TrailAvalanche(items=await service.trail_bulletins(db, trail, locale or header_locale))


@router.get("/avalanche/map", response_model=AvalancheMap)
async def avalanche_map(
    db: Db,
    header_locale: Annotated[str, Depends(request_locale)],
    locale: Annotated[Literal["ro", "en"] | None, Query(description="Language of `note`")] = None,
) -> AvalancheMap:
    """Areas with an active official bulletin and the bulletin itself, for the winter map (#712).

    Only relays the official source; an empty list when there is no active bulletin.
    """
    return AvalancheMap(items=await service.map_areas(db, locale or header_locale))


async def _audit(
    db: Database,
    request: Request,
    editor: CurrentUser,
    action: str,
    after: Document,
    before: Document | None,
) -> None:
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.id, action, "avalanche_bulletin", str(after["_id"]),
        service.audit_view(before), service.audit_view(after), ip,
    )  # fmt: skip


async def _out(db: Database, doc: Document) -> BulletinOut:
    return service.to_out(doc, await service.area_refs(db, [doc]))


@router.get("/admin/avalanche-bulletins", response_model=BulletinList)
async def list_bulletins(
    db: Db, _: Editor, page: Annotated[PageParams, Depends(page_params)]
) -> BulletinList:
    return await service.list_bulletins(db, page)


@router.post("/admin/avalanche-bulletins", response_model=BulletinOut, status_code=201)
async def create_bulletin(
    payload: BulletinIn, request: Request, db: Db, editor: Editor
) -> BulletinOut:
    doc = await service.create_bulletin(db, editor.id, payload)
    await _audit(db, request, editor, "avalanche_bulletin.create", doc, None)
    return await _out(db, doc)


@router.patch("/admin/avalanche-bulletins/{bulletin_id}", response_model=BulletinOut)
async def update_bulletin(
    bulletin_id: uuid.UUID, payload: BulletinPatch, request: Request, db: Db, editor: Editor
) -> BulletinOut:
    doc, before = await service.update_bulletin(db, bulletin_id, payload)
    await _audit(db, request, editor, "avalanche_bulletin.update", doc, before)
    return await _out(db, doc)
