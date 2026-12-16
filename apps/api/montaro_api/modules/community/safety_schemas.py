"""Request and response models of the community safety endpoints (issue #1341)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from montaro_api.core.pagination import Page
from montaro_api.modules.community.schemas import Author

MuteScope = Literal["post", "user", "club"]


class BlockOut(BaseModel):
    user_id: uuid.UUID
    blocked: bool


class BlockedUser(BaseModel):
    user: Author
    since: datetime


class BlockedPage(Page[BlockedUser]):
    pass


class MuteOut(BaseModel):
    scope: MuteScope
    target_id: uuid.UUID
    muted: bool


class MuteItem(BaseModel):
    scope: MuteScope
    target_id: uuid.UUID
    since: datetime


class MutePage(Page[MuteItem]):
    pass
