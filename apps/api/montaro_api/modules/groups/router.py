"""Group tours: `/api/v1/groups`."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.groups import service
from montaro_api.modules.groups.schemas import (
    CheckpointsIn,
    Group,
    GroupCreate,
    GroupPage,
    GroupPatch,
    InviteCreated,
    JoinRequest,
    RollCall,
    RollCallIn,
    RsvpIn,
)

router = APIRouter(prefix="/groups", tags=["groups"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]

_MEMBER_ERRORS: dict[int | str, dict[str, Any]] = {
    403: {"description": "not_a_member, or forbidden when the action is for the organizer"},
    404: {"description": "not_found"},
}


@router.post("", response_model=Group, status_code=201)
async def create(body: GroupCreate, db: Db, user: User) -> Group:
    """Creates a group; the caller is its organizer."""
    return await service.create(db, user.id, body, user.locale)


@router.get("", response_model=GroupPage)
async def list_(db: Db, user: User, page: Annotated[PageParams, Depends(page_params)]) -> GroupPage:
    """The groups the caller is in."""
    return await service.list_groups(db, user.id, page, user.locale)


# `/join` is declared before `/{group_id}` routes so that it is never read as an id.
@router.post(
    "/join",
    response_model=Group,
    responses={404: {"description": "not_found"}, 410: {"description": "invite_expired"}},
)
async def join(body: JoinRequest, db: Db, user: User) -> Group:
    """Joins the group of an invitation; 422 `group_full` at 50 members."""
    return await service.join(db, user.id, body.token, user.locale)


@router.get("/{group_id}", response_model=Group, responses=_MEMBER_ERRORS)
async def read(group_id: uuid.UUID, db: Db, user: User) -> Group:
    return await service.get(db, group_id, user.id, user.locale)


@router.patch("/{group_id}", response_model=Group, responses=_MEMBER_ERRORS)
async def patch(group_id: uuid.UUID, body: GroupPatch, db: Db, user: User) -> Group:
    return await service.update(db, user.id, group_id, body, user.locale)


@router.delete("/{group_id}", status_code=204, responses=_MEMBER_ERRORS)
async def delete(group_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, group_id)
    return Response(status_code=204)


@router.post(
    "/{group_id}/invites", response_model=InviteCreated, status_code=201, responses=_MEMBER_ERRORS
)
async def create_invite(group_id: uuid.UUID, db: Db, user: User) -> InviteCreated:
    """An invitation link valid for 7 days (organizer only)."""
    return await service.create_invite(db, user.id, group_id)


@router.post("/{group_id}/rsvp", response_model=Group, responses=_MEMBER_ERRORS)
async def rsvp(group_id: uuid.UUID, body: RsvpIn, db: Db, user: User) -> Group:
    return await service.set_rsvp(db, user.id, group_id, body.status, user.locale)


@router.delete("/{group_id}/members/{user_id}", status_code=204, responses=_MEMBER_ERRORS)
async def remove_member(group_id: uuid.UUID, user_id: uuid.UUID, db: Db, user: User) -> Response:
    """The organizer removes a member, or a member leaves."""
    await service.remove_member(db, user.id, group_id, user_id)
    return Response(status_code=204)


@router.put("/{group_id}/checkpoints", response_model=Group, responses=_MEMBER_ERRORS)
async def put_checkpoints(group_id: uuid.UUID, body: CheckpointsIn, db: Db, user: User) -> Group:
    """Replaces the checkpoints (organizer only, at most 20)."""
    return await service.replace_checkpoints(db, user.id, group_id, body, user.locale)


@router.post(
    "/{group_id}/roll-calls", response_model=RollCall, status_code=201, responses=_MEMBER_ERRORS
)
async def take_roll_call(group_id: uuid.UUID, body: RollCallIn, db: Db, user: User) -> RollCall:
    """Saves the roll call at a checkpoint (organizer or guide)."""
    return await service.take_roll_call(db, user.id, group_id, body)
