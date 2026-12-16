"""Public profile and showcase: `/api/v1/community/...` (#1337)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import profiles
from montaro_api.modules.community.profiles_schemas import (
    MyProfile,
    MyProfilePatch,
    PublicProfile,
)

router = APIRouter()

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/me/profile", response_model=MyProfile)
async def my_profile(db: Db, user: User) -> MyProfile:
    """The own profile settings; the first call creates the profile (everything private)."""
    return await profiles.my_profile(db, user.id)


@router.patch("/me/profile", response_model=MyProfile)
async def patch_my_profile(body: MyProfilePatch, db: Db, user: User) -> MyProfile:
    return await profiles.update_my_profile(db, user.id, body)


@router.get("/profiles/{handle}", response_model=PublicProfile)
async def public_profile(handle: str, db: Db, user: User) -> PublicProfile:
    """404 when there is no such profile, the person is not listed or blocked the caller."""
    return await profiles.public_profile(db, user.id, handle, user.locale)
