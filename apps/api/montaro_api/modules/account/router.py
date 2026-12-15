"""/api/v1/me: profile, e-mail change, password change and sessions."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.account import service
from montaro_api.modules.account.schemas import (
    AvatarRequest,
    ChangeEmailRequest,
    ChangePasswordRequest,
    ConfirmEmailRequest,
    MapPreferences,
    SessionList,
    UpdateProfileRequest,
    WeatherPreferences,
)
from montaro_api.modules.auth import service as auth_service
from montaro_api.modules.auth.backend import request_token
from montaro_api.modules.auth.schemas import Me

router = APIRouter(prefix="/me", tags=["account"])

DbDep = Annotated[Database, Depends(get_db)]
UserDep = Annotated[CurrentUser, Depends(get_current_user)]


@router.patch("", response_model=Me)
async def update_profile(body: UpdateProfileRequest, user: UserDep, db: DbDep) -> dict[str, object]:
    document = await service.update_profile(db, user.id, body.display_name, body.locale)
    return await auth_service.me(db, document)


@router.put("/avatar", response_model=Me)
async def put_avatar(body: AvatarRequest, user: UserDep, db: DbDep) -> dict[str, object]:
    """Chooses one of the 15 drawings, or `{"avatar": null}` to remove it."""
    document = await service.set_avatar(db, user.id, body.avatar)
    return await auth_service.me(db, document)


@router.post("/email", status_code=202)
async def change_email(body: ChangeEmailRequest, user: UserDep, db: DbDep) -> dict[str, str]:
    """Always 202 once the caller is checked: no hint whether the new address has an account."""
    await service.request_email_change(
        db,
        get_settings().web_url,
        user.id,
        str(body.new_email),
        body.password,
        None if body.confirm_email is None else str(body.confirm_email),
    )
    return {"status": "accepted"}


@router.post("/email/confirm", response_model=Me)
async def confirm_email(body: ConfirmEmailRequest, user: UserDep, db: DbDep) -> dict[str, object]:
    document = await service.confirm_email_change(db, user.id, body.token)
    return await auth_service.me(db, document)


@router.post("/password", status_code=204)
async def change_password(
    body: ChangePasswordRequest, request: Request, user: UserDep, db: DbDep
) -> Response:
    current = await service.current_session_id(db, request_token(request))
    await service.change_password(db, user.id, current, body.current_password, body.new_password)
    return Response(status_code=204)


@router.get("/sessions", response_model=SessionList)
async def list_sessions(request: Request, user: UserDep, db: DbDep) -> dict[str, object]:
    current = await service.current_session_id(db, request_token(request))
    return {"items": await service.list_sessions(db, user.id, current)}


@router.delete("/sessions/{session_id}", status_code=204)
async def revoke_session(session_id: str, request: Request, user: UserDep, db: DbDep) -> Response:
    current = await service.current_session_id(db, request_token(request))
    await service.revoke_other_session(db, user.id, current, session_id)
    return Response(status_code=204)


@router.get("/map-preferences", response_model=MapPreferences)
async def get_map_preferences(user: UserDep, db: DbDep) -> dict[str, object]:
    """The base map and layer switches saved on the account, so they follow the user."""
    return await service.map_preferences(db, user.id)


@router.put("/map-preferences", response_model=MapPreferences)
async def put_map_preferences(body: MapPreferences, user: UserDep, db: DbDep) -> dict[str, object]:
    return await service.save_map_preferences(
        db, user.id, body.basemap, body.layers, body.hidden.model_dump() if body.hidden else None
    )


@router.get("/weather-preferences", response_model=WeatherPreferences)
async def get_weather_preferences(user: UserDep, db: DbDep) -> dict[str, object]:
    """Whether the weather band of `/explore` was left open or minimized."""
    return await service.weather_preferences(db, user.id)


@router.put("/weather-preferences", response_model=WeatherPreferences)
async def put_weather_preferences(
    body: WeatherPreferences, user: UserDep, db: DbDep
) -> dict[str, object]:
    return await service.save_weather_preferences(db, user.id, bool(body.open))
