"""Friends: `/api/v1/community/friends` (#1374). Mounted by `router.py`; every endpoint needs a
signed-in user. People are addressed by their user id."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import friends
from montaro_api.modules.community.friends_schemas import (
    FriendPage,
    FriendRequestIn,
    FriendshipOut,
    SearchOut,
    SearchText,
    SuggestionsOut,
)

router = APIRouter(prefix="/friends")

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]


@router.get("", response_model=FriendPage)
async def list_friends(
    db: Db, user: User, page: Page, q: Annotated[SearchText | None, Query(max_length=80)] = None
) -> FriendPage:
    """The friends of the caller, the newest first; `q` filters by name."""
    return await friends.list_friends(db, user.id, page, q)


@router.get("/search", response_model=SearchOut)
async def search_users(q: Annotated[SearchText, Query()], db: Db, user: User) -> SearchOut:
    """Finds people by name or handle. Only people who agreed to be listed in the community;
    never the people the caller blocked or who blocked the caller. Needs the caller's own
    opt-in (403 `not_listed`)."""
    return await friends.search_users(db, user.id, q)


@router.get("/suggestions", response_model=SuggestionsOut)
async def suggestions(db: Db, user: User) -> SuggestionsOut:
    """People who follow each other with the caller."""
    return await friends.suggestions(db, user.id)


@router.get("/requests/received", response_model=FriendPage)
async def received(db: Db, user: User, page: Page) -> FriendPage:
    return await friends.list_received(db, user.id, page)


@router.get("/requests/sent", response_model=FriendPage)
async def sent(db: Db, user: User, page: Page) -> FriendPage:
    return await friends.list_sent(db, user.id, page)


@router.post("/requests", response_model=FriendshipOut, status_code=201)
async def send_request(body: FriendRequestIn, db: Db, user: User) -> FriendshipOut:
    """Asks a person to be friends. If that person already asked the caller, the request is
    accepted. 403 `friend_requests_not_allowed` when the person turned requests off; 429 when
    the limits of #1341 are reached."""
    return await friends.send_request(db, user.id, body.user_id)


@router.post("/requests/{user_id}/accept", response_model=FriendshipOut)
async def accept(user_id: uuid.UUID, db: Db, user: User) -> FriendshipOut:
    return await friends.accept_request(db, user.id, user_id)


@router.post("/requests/{user_id}/decline", status_code=204)
async def decline(user_id: uuid.UUID, db: Db, user: User) -> Response:
    await friends.decline_request(db, user.id, user_id)
    return Response(status_code=204)


@router.delete("/requests/{user_id}", status_code=204)
async def cancel(user_id: uuid.UUID, db: Db, user: User) -> Response:
    """Cancels a request the caller sent."""
    await friends.cancel_request(db, user.id, user_id)
    return Response(status_code=204)


@router.delete("/{user_id}", status_code=204)
async def remove(user_id: uuid.UUID, db: Db, user: User) -> Response:
    await friends.remove_friend(db, user.id, user_id)
    return Response(status_code=204)
