"""Devices and notification preferences of the logged-in user."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.notifications import service
from montaro_api.modules.notifications.schemas import DeviceIn, Preferences, PreferencesPatch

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
