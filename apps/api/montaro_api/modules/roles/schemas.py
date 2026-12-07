import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from montaro_api.core.pagination import Page

Role = Literal["moderator", "editor", "admin", "park_admin", "hut_keeper", "guide"]


class Scope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["area", "poi"]
    id: uuid.UUID


class RoleGrant(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role
    scope: Scope | None = None


class RolesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    roles: list[RoleGrant]


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    created_at: datetime
    roles: list[RoleGrant]
    banned_until: datetime | None


UserPage = Page[UserOut]
