"""Events: propose (verified users), public list, and the admins' verification queue."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.alerts.service import Editor, get_editor
from montaro_api.modules.events import service
from montaro_api.modules.events.schemas import (
    AdminEvent,
    AdminEventList,
    EventIn,
    Kind,
    PublicEventList,
    StatusPatch,
    SubmittedEvent,
)

router = APIRouter(tags=["events"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
EditorDep = Annotated[Editor, Depends(get_editor)]


@router.post("/events", response_model=SubmittedEvent, status_code=201)
async def propose(payload: EventIn, db: Db, current: User) -> SubmittedEvent:
    """The event stays `pending` and out of every public list until an admin approves it."""
    user = await service.require_verified(db, current.id)
    return service.to_submitted(await service.create_event(db, user, payload))


@router.get("/events", response_model=PublicEventList)
async def list_events(
    db: Db,
    bbox: Annotated[str | None, Query(description="west,south,east,north")] = None,
    kind: Kind | None = None,
) -> PublicEventList:
    """Approved events that have not ended, soonest first; never the proposer."""
    return PublicEventList(items=service.to_public(await service.list_public(db, bbox, kind)))


@router.get("/admin/events", response_model=AdminEventList)
async def admin_list(db: Db, editor: EditorDep, status: str | None = None) -> AdminEventList:
    return AdminEventList(items=service.to_admin(await service.list_for_admin(db, editor, status)))


@router.patch("/admin/events/{event_id}", response_model=AdminEvent)
async def admin_update(
    event_id: uuid.UUID, payload: StatusPatch, request: Request, db: Db, editor: EditorDep
) -> AdminEvent:
    after, before = await service.update_status(db, editor, event_id, payload)
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.user.id, "event.update", "event", str(event_id),
        service.audit_view(before), service.audit_view(after), ip,
    )  # fmt: skip
    return service.to_admin([after])[0]
