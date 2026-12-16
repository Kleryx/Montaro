"""Devices and notification preferences of the logged-in user."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import StreamingResponse

from montaro_api.core import models as m

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.notifications import inbox, service
from montaro_api.modules.notifications.schemas import (
    DeviceIn,
    InboxPage,
    Preferences,
    PreferencesPatch,
    UnreadCount,
)

STREAM_SECONDS = 60
POLL_SECONDS = 3
PING_EVERY = 5

router = APIRouter(tags=["notifications"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.post("/me/devices", status_code=204)
async def register_device(payload: DeviceIn, db: Db, user: User) -> Response:
    await service.register_device(db, user.id, payload)
    return Response(status_code=204)


@router.delete("/me/devices/{expo_push_token:path}", status_code=204)
async def delete_device(expo_push_token: str, db: Db, user: User) -> Response:
    await service.delete_device(db, user.id, expo_push_token)
    return Response(status_code=204)


@router.get("/me/notification-preferences", response_model=Preferences)
async def get_preferences(db: Db, user: User) -> Preferences:
    return await service.get_preferences(db, user.id)


@router.patch("/me/notification-preferences", response_model=Preferences)
async def patch_preferences(payload: PreferencesPatch, db: Db, user: User) -> Preferences:
    return await service.update_preferences(db, user.id, payload)


# --- inbox -----------------------------------------------------------------------------------


@router.get("/me/notifications", response_model=InboxPage)
async def list_notifications(
    db: Db,
    user: User,
    unread: bool = False,
    cursor: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=inbox.MAX_PAGE_SIZE)] = inbox.PAGE_SIZE,
) -> InboxPage:
    """The in-site inbox, newest first. `unread=true` keeps only the unread ones."""
    return await inbox.list_inbox(db, user.id, unread=unread, cursor=cursor, limit=limit)


@router.get("/me/notifications/unread-count", response_model=UnreadCount)
async def unread_count(db: Db, user: User) -> UnreadCount:
    return UnreadCount(unread=await inbox.unread_count(db, user.id))


def _frame(event: str, data: dict[str, Any], event_id: str | None = None) -> str:
    lines = [f"id: {event_id}"] if event_id else []
    lines += [f"event: {event}", f"data: {json.dumps(data, separators=(',', ':'))}", "", ""]
    return "\n".join(lines)


async def _events(
    request: Request, db: Database, user_id: uuid.UUID, since: tuple[Any, uuid.UUID]
) -> AsyncIterator[str]:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + STREAM_SECONDS
    quiet = 0
    yield "retry: 3000\n\n"
    last = await inbox.unread_count(db, user_id)
    yield _frame("unread", {"unread": last})  # the state when it opens: nothing is lost
    while loop.time() < deadline:
        if await request.is_disconnected():
            return
        found = await inbox.changed_since(db, user_id, since)
        count = await inbox.unread_count(db, user_id)
        if found:
            since = (found[-1]["created_at"], found[-1]["_id"])
            yield _frame(
                "notification",
                {"unread": count, "ids": [str(r["_id"]) for r in found]},
                inbox.event_id(found[-1]),
            )
        elif count != last:  # read or deleted somewhere else (another tab, the phone)
            yield _frame("unread", {"unread": count})
        last = count
        quiet = 0 if found else quiet + 1
        if quiet and quiet % PING_EVERY == 0:
            yield ": ping\n\n"
        await asyncio.sleep(POLL_SECONDS)


@router.get("/me/notifications/stream")
async def stream_notifications(
    request: Request,
    db: Db,
    user: User,
    after: Annotated[str | None, Query(max_length=80)] = None,
    last_event_id: Annotated[str | None, Header(max_length=80)] = None,
) -> StreamingResponse:
    """Server-Sent Events: `unread` (the count) and `notification` (the count and the ids, never
    a title or a text). It ends after about a minute and `EventSource` reconnects with
    `Last-Event-ID`. The client reads the content with `GET /me/notifications`. Where SSE is
    not available it polls `GET /me/notifications/unread-count` instead."""
    since = inbox.parse_cursor(last_event_id or after) or (m.now(), uuid.UUID(int=0))
    return StreamingResponse(
        _events(request, db, user.id, since),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@router.post("/me/notifications/read-all", status_code=204)
async def read_all(db: Db, user: User) -> Response:
    await inbox.mark_all_read(db, user.id)
    return Response(status_code=204)


@router.post("/me/notifications/{notification_id}/read", status_code=204)
async def read_one(notification_id: uuid.UUID, db: Db, user: User) -> Response:
    await inbox.mark_read(db, user.id, notification_id)
    return Response(status_code=204)


@router.delete("/me/notifications/{notification_id}", status_code=204)
async def delete_one(notification_id: uuid.UUID, db: Db, user: User) -> Response:
    await inbox.delete(db, user.id, notification_id)
    return Response(status_code=204)
