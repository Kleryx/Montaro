"""Request and response models of the friends feature (#1374)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from montaro_api.modules.community.schemas import Author

# How the caller stands to a person: `none` (no request yet), `friend`, `request_sent` (the
# caller asked), `request_received` (the person asked the caller).
Relation = Literal["none", "friend", "request_sent", "request_received"]


class FriendRequestIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID


class FriendUser(BaseModel):
    """A person as shown in the friends lists and in search. `handle` is `null` while the person
    has no profile page yet (unknown)."""

    user: Author
    handle: str | None = None
    relation: Relation
    # `false` when the person does not accept requests, or the relation is not `none`.
    can_request: bool


class FriendItem(BaseModel):
    user: Author
    handle: str | None = None
    # When the friendship was accepted (friends) or the request was made (requests).
    since: datetime


class FriendPage(BaseModel):
    items: list[FriendItem]
    next_cursor: str | None = None


class FriendshipOut(BaseModel):
    user_id: uuid.UUID
    status: Literal["pending", "accepted"]
    # `true` when the caller asked; `false` when the other person did.
    requested_by_me: bool


class SearchOut(BaseModel):
    items: list[FriendUser]


class Suggestion(BaseModel):
    user: Author
    handle: str | None = None
    mutual_follow: bool


class SuggestionsOut(BaseModel):
    items: list[Suggestion]


SearchText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
