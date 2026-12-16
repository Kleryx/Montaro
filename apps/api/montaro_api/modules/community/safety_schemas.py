"""Request and response models of the community safety endpoints (issue #1341)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from montaro_api.core.pagination import Page
from montaro_api.modules.community.schemas import Author

MuteScope = Literal["post", "user", "club"]


class RulesState(BaseModel):
    """`version` is the current version of the rules; `accepted` is true only for that version."""

    version: int
    accepted: bool
    accepted_version: int | None
    accepted_at: datetime | None


class RulesAccept(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int
    # The person confirms they meet the minimum age of the privacy policy.
    age_confirmed: bool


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
