"""Community safety: rules, blocks and mutes. Mounted under `/api/v1/community` by `router.py`."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import safety
from montaro_api.modules.community.safety_schemas import (
    BlockedPage,
    BlockOut,
    MuteOut,
    MutePage,
    MuteScope,
    RulesAccept,
    RulesState,
)

router = APIRouter()

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]


@router.get("/rules", response_model=RulesState)
async def rules(db: Db, user: User) -> RulesState:
    """The current version of the rules and whether the caller accepted it."""
    return RulesState(**await safety.get_acceptance(db, user.id))


@router.put("/rules", response_model=RulesState)
async def accept_rules(body: RulesAccept, db: Db, user: User) -> RulesState:
    """Accepting the rules of this version, with the minimum age confirmed. Posting and
    commenting answer `403 rules_not_accepted` until then."""
    return RulesState(**await safety.accept_rules(db, user.id, body.version, body.age_confirmed))


@router.get("/blocks", response_model=BlockedPage)
async def blocks(db: Db, user: User, page: Page) -> BlockedPage:
    return BlockedPage(**await safety.list_blocks(db, user.id, page))


@router.put("/blocks/{user_id}", response_model=BlockOut)
async def block(user_id: uuid.UUID, db: Db, user: User) -> BlockOut:
    """Blocking is private. Neither person sees the other's posts and comments or can react,
    comment or follow; following ends both ways."""
    return BlockOut(**await safety.block(db, user.id, user_id))


@router.delete("/blocks/{user_id}", response_model=BlockOut)
async def unblock(user_id: uuid.UUID, db: Db, user: User) -> BlockOut:
    return BlockOut(**await safety.unblock(db, user.id, user_id))


@router.get("/mutes", response_model=MutePage)
async def mutes(db: Db, user: User, page: Page) -> MutePage:
    return MutePage(**await safety.list_mutes(db, user.id, page))


@router.put("/mutes/{scope}/{target_id}", response_model=MuteOut)
async def mute(scope: MuteScope, target_id: uuid.UUID, db: Db, user: User) -> MuteOut:
    """Turns off notifications for one post, one person or one club."""
    return MuteOut(**await safety.mute(db, user.id, scope, target_id))


@router.delete("/mutes/{scope}/{target_id}", response_model=MuteOut)
async def unmute(scope: MuteScope, target_id: uuid.UUID, db: Db, user: User) -> MuteOut:
    return MuteOut(**await safety.unmute(db, user.id, scope, target_id))
