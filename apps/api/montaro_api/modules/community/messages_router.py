"""Community chats: `/api/v1/community/conversations` and `/api/v1/community/messages/stream`.
Mounted by `router.py`; every endpoint needs a signed-in user.

Real time is Server-Sent Events (SSE): see `stream` below and the pull request of #1339."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import StreamingResponse

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import messages
from montaro_api.modules.community.messages_schemas import (
    ConversationCreate,
    ConversationOut,
    ConversationPage,
    MessageCreate,
    MessageOut,
    MessagePage,
    ReadOut,
    ReportIn,
    ReportOut,
    ResponseIn,
    UnreadOut,
)

router = APIRouter()

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]

# One connection lasts this long, then the client (EventSource) reconnects by itself with
# `Last-Event-ID`. Short connections survive the proxies and the restarts of the hosting.
STREAM_SECONDS = 50
POLL_SECONDS = 2.0
PING_EVERY = 10
UNREAD_EVERY = 5  # polls between two checks of the unread counter when nothing arrived


@router.get("/conversations", response_model=ConversationPage)
async def list_conversations(db: Db, user: User, page: Page) -> ConversationPage:
    """The chats of the caller, the most recent first."""
    return await messages.list_conversations(db, user.id, page)


@router.post("/conversations", response_model=ConversationOut)
async def create_conversation(body: ConversationCreate, db: Db, user: User) -> ConversationOut:
    """Opens a direct chat (or returns the one that exists), a chat of friends or the chat of a
    club. Writing is allowed only between people who follow each other or share a club."""
    return await messages.create_conversation(db, user.id, body)


@router.get("/messages/unread-count", response_model=UnreadOut)
async def unread_count(db: Db, user: User) -> UnreadOut:
    """Unread messages: the total and per conversation. Respects blocks and mutes. The stream
    below sends the same numbers as an `unread` event, so the top bar updates in real time."""
    return await messages.unread_counts(db, user.id)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
async def get_conversation(conversation_id: uuid.UUID, db: Db, user: User) -> ConversationOut:
    return await messages.get_conversation(db, user.id, conversation_id)


@router.post("/conversations/{conversation_id}/leave", status_code=204)
async def leave_conversation(conversation_id: uuid.UUID, db: Db, user: User) -> Response:
    await messages.leave_conversation(db, user.id, conversation_id)
    return Response(status_code=204)


@router.put("/conversations/{conversation_id}/read", response_model=ReadOut)
async def mark_read(conversation_id: uuid.UUID, db: Db, user: User) -> ReadOut:
    return await messages.mark_read(db, user.id, conversation_id)


@router.get("/conversations/{conversation_id}/messages", response_model=MessagePage)
async def list_messages(
    conversation_id: uuid.UUID, db: Db, user: User, page: Page
) -> MessagePage:
    """Newest first; `next_cursor` goes back in time."""
    return await messages.list_messages(db, user.id, conversation_id, page, user.locale)


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut, status_code=201)
async def send_message(
    conversation_id: uuid.UUID, body: MessageCreate, db: Db, user: User
) -> MessageOut:
    """Sends a message with text and/or one attachment (trail, own plan, own photo). With
    `join: true` and a plan it asks "vin cu mine?". Answers `403 rules_not_accepted` before the
    community rules are accepted and `429 rate_limited` when the person writes too fast."""
    return await messages.send_message(db, user.id, conversation_id, body, user.locale)


@router.delete("/conversations/{conversation_id}/messages/{message_id}", status_code=204)
async def delete_message(
    conversation_id: uuid.UUID, message_id: uuid.UUID, db: Db, user: User
) -> Response:
    """Only the author; the message disappears for everybody."""
    await messages.delete_message(db, user.id, conversation_id, message_id)
    return Response(status_code=204)


@router.put(
    "/conversations/{conversation_id}/messages/{message_id}/response", response_model=MessageOut
)
async def respond(
    conversation_id: uuid.UUID, message_id: uuid.UUID, body: ResponseIn, db: Db, user: User
) -> MessageOut:
    """The answer to a "vin cu mine?" message: yes, maybe or no."""
    return await messages.respond(db, user.id, conversation_id, message_id, body.answer, user.locale)


@router.post(
    "/conversations/{conversation_id}/messages/{message_id}/report", response_model=ReportOut
)
async def report_message(
    conversation_id: uuid.UUID, message_id: uuid.UUID, body: ReportIn, db: Db, user: User
) -> ReportOut:
    """Reports a message of somebody else. The author is not told."""
    return await messages.report_message(db, user.id, conversation_id, message_id, body)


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
    last_total: int | None = None
    polls = 0
    while loop.time() < deadline:
        if await request.is_disconnected():
            return
        found = await messages.new_messages_since(db, user_id, since)
        for message in found:
            since = (message["created_at"], message["_id"])
            yield _frame(
                "message",
                {
                    "conversation_id": str(message["conversation_id"]),
                    "message_id": str(message["_id"]),
                },
                messages.event_id(message),
            )
        # The counter is sent when the stream opens, when something arrived, and now and then
        # (a chat read on another device lowers it).
        if last_total is None or found or polls % UNREAD_EVERY == 0:
            unread = await messages.unread_counts(db, user_id)
            if unread.total != last_total:
                last_total = unread.total
                yield _frame("unread", unread.model_dump(mode="json"))
        polls += 1
        quiet = 0 if found else quiet + 1
        if quiet and quiet % PING_EVERY == 0:
            yield ": ping\n\n"  # keeps the connection open through proxies
        await asyncio.sleep(POLL_SECONDS)


@router.get("/messages/stream")
async def stream(
    request: Request,
    db: Db,
    user: User,
    after: Annotated[str | None, Query(max_length=80)] = None,
    last_event_id: Annotated[str | None, Header(max_length=80)] = None,
) -> StreamingResponse:
    """Server-Sent Events: one `message` event (`conversation_id`, `message_id`, never the text)
    for each new message in the chats of the caller, and an `unread` event (the body of
    `GET /messages/unread-count`) when the stream opens and whenever the total changes. It starts after `Last-Event-ID` (or
    `after`), or from now, and ends after about a minute; EventSource then reconnects. The
    client reads the content through the normal endpoints, which check access again, and
    reloads the chats when the stream opens, so nothing is lost between two connections."""
    since = messages.parse_event_id(last_event_id or after) or (m.now(), uuid.UUID(int=0))
    return StreamingResponse(
        _events(request, db, user.id, since),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
