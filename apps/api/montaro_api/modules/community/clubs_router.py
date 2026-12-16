"""Clubs and their forum: `/api/v1/community/clubs`. Mounted by `router.py` (issue #1338)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import clubs
from montaro_api.modules.community.clubs_schemas import (
    Club,
    ClubCreate,
    ClubEvent,
    ClubEventPage,
    ClubPage,
    ClubPatch,
    ClubType,
    CommentIn,
    EventCreate,
    Interest,
    InviteOut,
    JoinIn,
    Member,
    MemberPage,
    RoleIn,
    RsvpIn,
    Topic,
    TopicComment,
    TopicCommentPage,
    TopicCreate,
    TopicPage,
    TopicPatch,
)
from montaro_api.modules.community.schemas import PostPage

router = APIRouter(prefix="/clubs", tags=["community-clubs"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]

_MEMBER: dict[int | str, dict[str, Any]] = {
    403: {"description": "not_a_member, or forbidden for the caller's role"},
    404: {"description": "not_found (also for a private club the caller is not in)"},
}


@router.get("", response_model=ClubPage)
async def list_clubs(
    db: Db,
    user: User,
    page: Page,
    q: Annotated[str | None, Query(max_length=80)] = None,
    club_type: ClubType | None = None,
    interest: Interest | None = None,
    county_id: uuid.UUID | None = None,
    mine: bool = False,
) -> ClubPage:
    """Public clubs and the caller's own; private clubs only for their members."""
    return await clubs.list_clubs(
        db, user.id, page, q=q, club_type=club_type, interest=interest, county_id=county_id,
        mine=mine,
    )


@router.post("", response_model=Club, status_code=201)
async def create_club(body: ClubCreate, db: Db, user: User) -> Club:
    """Creates a club; the caller is its admin. 403 `rules_not_accepted` until the community
    rules are accepted; 429 after 3 clubs in a day."""
    return await clubs.create_club(db, user.id, body)


# `/join` and `/invitation` are declared before `/{club_id}` routes.
@router.post("/join", response_model=Club, responses={404: {"description": "not_found"}})
async def join_with_invitation(body: JoinIn, db: Db, user: User) -> Club:
    """Joins the club of an invitation (`token`); 410 `invite_expired`."""
    return await clubs.join(db, user.id, None, body)


@router.post("/invitation", response_model=Club, responses={404: {"description": "not_found"}})
async def preview_invitation(body: JoinIn, db: Db, user: User) -> Club:
    """The club behind an invitation, with its rules, before joining."""
    return await clubs.preview_invitation(db, user.id, body.token or "")


@router.get("/{club_id}", response_model=Club, responses=_MEMBER)
async def get_club(club_id: uuid.UUID, db: Db, user: User) -> Club:
    return await clubs.get_club(db, user.id, club_id)


@router.patch("/{club_id}", response_model=Club, responses=_MEMBER)
async def update_club(club_id: uuid.UUID, body: ClubPatch, db: Db, user: User) -> Club:
    return await clubs.update_club(db, user.id, club_id, body)


@router.delete("/{club_id}", status_code=204, responses=_MEMBER)
async def delete_club(club_id: uuid.UUID, db: Db, user: User) -> Response:
    await clubs.delete_club(db, user.id, club_id)
    return Response(status_code=204)


@router.post("/{club_id}/join", response_model=Club, responses=_MEMBER)
async def join(club_id: uuid.UUID, body: JoinIn, db: Db, user: User) -> Club:
    """Joins a public club. 422 `club_rules_not_accepted` when the club has rules and
    `accept_rules` is not true; 403 `banned_from_club`; 422 `club_full`."""
    return await clubs.join(db, user.id, club_id, body)


@router.post("/{club_id}/invites", response_model=InviteOut, status_code=201, responses=_MEMBER)
async def create_invite(club_id: uuid.UUID, db: Db, user: User) -> InviteOut:
    return await clubs.create_invite(db, user.id, club_id)


@router.get("/{club_id}/members", response_model=MemberPage, responses=_MEMBER)
async def members(club_id: uuid.UUID, db: Db, user: User, page: Page) -> MemberPage:
    return await clubs.list_members(db, user.id, club_id, page)


@router.put("/{club_id}/members/{user_id}/role", response_model=Member, responses=_MEMBER)
async def set_role(club_id: uuid.UUID, user_id: uuid.UUID, body: RoleIn, db: Db, user: User) -> Member:
    return await clubs.set_role(db, user.id, club_id, user_id, body.role)


@router.delete("/{club_id}/members/{user_id}", status_code=204, responses=_MEMBER)
async def remove_member(
    club_id: uuid.UUID, user_id: uuid.UUID, db: Db, user: User, ban: bool = False
) -> Response:
    """A person leaves (`user_id` is theirs); an admin or a moderator removes someone, and
    `ban` keeps them from joining again."""
    await clubs.remove_member(db, user.id, club_id, user_id, ban)
    return Response(status_code=204)


@router.get("/{club_id}/posts", response_model=PostPage, responses=_MEMBER)
async def club_posts(club_id: uuid.UUID, db: Db, user: User, page: Page) -> PostPage:
    """Posts made for the club (`POST /community/posts` with `visibility: group`)."""
    return await clubs.club_posts(db, user.id, club_id, page, user.locale)


@router.get("/{club_id}/topics", response_model=TopicPage, responses=_MEMBER)
async def topics(club_id: uuid.UUID, db: Db, user: User, page: Page) -> TopicPage:
    return await clubs.list_topics(db, user.id, club_id, page)


@router.post("/{club_id}/topics", response_model=Topic, status_code=201, responses=_MEMBER)
async def create_topic(club_id: uuid.UUID, body: TopicCreate, db: Db, user: User) -> Topic:
    return await clubs.create_topic(db, user.id, club_id, body)


@router.get("/{club_id}/topics/{topic_id}", response_model=Topic, responses=_MEMBER)
async def get_topic(club_id: uuid.UUID, topic_id: uuid.UUID, db: Db, user: User) -> Topic:
    return await clubs.get_topic(db, user.id, club_id, topic_id)


@router.patch("/{club_id}/topics/{topic_id}", response_model=Topic, responses=_MEMBER)
async def update_topic(
    club_id: uuid.UUID, topic_id: uuid.UUID, body: TopicPatch, db: Db, user: User
) -> Topic:
    return await clubs.update_topic(db, user.id, club_id, topic_id, body)


@router.delete("/{club_id}/topics/{topic_id}", status_code=204, responses=_MEMBER)
async def delete_topic(club_id: uuid.UUID, topic_id: uuid.UUID, db: Db, user: User) -> Response:
    await clubs.delete_topic(db, user.id, club_id, topic_id)
    return Response(status_code=204)


@router.get(
    "/{club_id}/topics/{topic_id}/comments", response_model=TopicCommentPage, responses=_MEMBER
)
async def topic_comments(
    club_id: uuid.UUID, topic_id: uuid.UUID, db: Db, user: User, page: Page
) -> TopicCommentPage:
    return await clubs.list_topic_comments(db, user.id, club_id, topic_id, page)


@router.post(
    "/{club_id}/topics/{topic_id}/comments",
    response_model=TopicComment,
    status_code=201,
    responses=_MEMBER,
)
async def add_topic_comment(
    club_id: uuid.UUID, topic_id: uuid.UUID, body: CommentIn, db: Db, user: User
) -> TopicComment:
    """422 `topic_locked` when a moderator closed the topic."""
    return await clubs.add_topic_comment(db, user.id, club_id, topic_id, body)


@router.delete(
    "/{club_id}/topics/{topic_id}/comments/{comment_id}", status_code=204, responses=_MEMBER
)
async def delete_topic_comment(
    club_id: uuid.UUID, topic_id: uuid.UUID, comment_id: uuid.UUID, db: Db, user: User
) -> Response:
    await clubs.delete_topic_comment(db, user.id, club_id, topic_id, comment_id)
    return Response(status_code=204)


@router.get("/{club_id}/events", response_model=ClubEventPage, responses=_MEMBER)
async def events(club_id: uuid.UUID, db: Db, user: User) -> ClubEventPage:
    return await clubs.list_events(db, user.id, club_id, user.locale)


@router.post("/{club_id}/events", response_model=ClubEvent, status_code=201, responses=_MEMBER)
async def create_event(club_id: uuid.UUID, body: EventCreate, db: Db, user: User) -> ClubEvent:
    """Admins and moderators. Links to a trail, an approved event of `/events` and one of the
    caller's plans are checked."""
    return await clubs.create_event(db, user.id, club_id, body, user.locale)


@router.delete("/{club_id}/events/{event_id}", status_code=204, responses=_MEMBER)
async def delete_event(club_id: uuid.UUID, event_id: uuid.UUID, db: Db, user: User) -> Response:
    await clubs.delete_event(db, user.id, club_id, event_id)
    return Response(status_code=204)


@router.put("/{club_id}/events/{event_id}/rsvp", response_model=ClubEvent, responses=_MEMBER)
async def event_rsvp(
    club_id: uuid.UUID, event_id: uuid.UUID, body: RsvpIn, db: Db, user: User
) -> ClubEvent:
    return await clubs.set_event_rsvp(db, user.id, club_id, event_id, body.status, user.locale)
