"""Community: `/api/v1/community`. Every endpoint needs a signed-in user (401 otherwise)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import service
from montaro_api.modules.community.schemas import (
    Comment,
    CommentCreate,
    CommentPage,
    FeedScope,
    FollowedPage,
    FollowOut,
    Post,
    PostCreate,
    PostPage,
    PostPatch,
    ReactionIn,
    ReactionOut,
    SaveOut,
)

router = APIRouter(prefix="/community", tags=["community"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]

_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    404: {"description": "not_found (also for a post the caller may not see)"}
}


@router.post("/posts", response_model=Post, status_code=201)
async def create_post(body: PostCreate, db: Db, user: User) -> Post:
    """Creates a post. An activity post shares only what the author turned on."""
    return await service.create_post(db, user.id, body, user.locale)


@router.get("/posts/{post_id}", response_model=Post, responses=_NOT_FOUND)
async def read_post(post_id: uuid.UUID, db: Db, user: User) -> Post:
    return await service.get_post(db, user.id, post_id, user.locale)


@router.patch("/posts/{post_id}", response_model=Post, responses=_NOT_FOUND)
async def patch_post(post_id: uuid.UUID, body: PostPatch, db: Db, user: User) -> Post:
    """The text and the audience of the caller's own post."""
    return await service.update_post(db, user.id, post_id, body, user.locale)


@router.delete("/posts/{post_id}", status_code=204, responses=_NOT_FOUND)
async def delete_post(post_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete_post(db, user.id, post_id)
    return Response(status_code=204)


@router.get("/feed", response_model=PostPage)
async def feed(
    db: Db,
    user: User,
    page: Page,
    scope: Annotated[FeedScope, Query()] = "for_you",
    county_id: Annotated[uuid.UUID | None, Query()] = None,
) -> PostPage:
    """`following`: people the caller follows. `for_you`: the activities and counties of the
    caller's own activities and posts. `nearby`: a county named by `county_id`, never a
    position."""
    return await service.feed(db, user.id, scope, county_id, page, user.locale)


@router.get("/saved", response_model=PostPage)
async def saved(db: Db, user: User, page: Page) -> PostPage:
    return await service.saved_posts(db, user.id, page, user.locale)


@router.get("/users/{user_id}/posts", response_model=PostPage)
async def posts_of(user_id: uuid.UUID, db: Db, user: User, page: Page) -> PostPage:
    """The posts of a person that the caller may see."""
    return await service.user_posts(db, user.id, user_id, page, user.locale)


@router.get("/following", response_model=FollowedPage)
async def following(db: Db, user: User, page: Page) -> FollowedPage:
    return await service.list_following(db, user.id, page)


@router.put("/users/{user_id}/follow", response_model=FollowOut)
async def follow(user_id: uuid.UUID, db: Db, user: User) -> FollowOut:
    return await service.follow(db, user.id, user_id)


@router.delete("/users/{user_id}/follow", response_model=FollowOut)
async def unfollow(user_id: uuid.UUID, db: Db, user: User) -> FollowOut:
    return await service.unfollow(db, user.id, user_id)


@router.put("/posts/{post_id}/save", response_model=SaveOut, responses=_NOT_FOUND)
async def save(post_id: uuid.UUID, db: Db, user: User) -> SaveOut:
    return await service.save(db, user.id, post_id)


@router.delete("/posts/{post_id}/save", response_model=SaveOut)
async def unsave(post_id: uuid.UUID, db: Db, user: User) -> SaveOut:
    return await service.unsave(db, user.id, post_id)


@router.get("/posts/{post_id}/comments", response_model=CommentPage, responses=_NOT_FOUND)
async def comments(post_id: uuid.UUID, db: Db, user: User, page: Page) -> CommentPage:
    """Oldest first; replies carry `parent_id` (one level)."""
    return await service.list_comments(db, user.id, post_id, page)


@router.post(
    "/posts/{post_id}/comments", response_model=Comment, status_code=201, responses=_NOT_FOUND
)
async def add_comment(post_id: uuid.UUID, body: CommentCreate, db: Db, user: User) -> Comment:
    return await service.add_comment(db, user.id, post_id, body)


@router.delete("/posts/{post_id}/comments/{comment_id}", status_code=204, responses=_NOT_FOUND)
async def delete_comment(post_id: uuid.UUID, comment_id: uuid.UUID, db: Db, user: User) -> Response:
    """By the author of the comment or of the post."""
    await service.delete_comment(db, user.id, post_id, comment_id)
    return Response(status_code=204)


@router.put("/posts/{post_id}/reaction", response_model=ReactionOut, responses=_NOT_FOUND)
async def react_post(post_id: uuid.UUID, body: ReactionIn, db: Db, user: User) -> ReactionOut:
    """One reaction per person; a new kind replaces the old one."""
    return await service.react(db, user.id, "post", post_id, body.kind)


@router.delete("/posts/{post_id}/reaction", response_model=ReactionOut, responses=_NOT_FOUND)
async def unreact_post(post_id: uuid.UUID, db: Db, user: User) -> ReactionOut:
    return await service.unreact(db, user.id, "post", post_id)


@router.put("/comments/{comment_id}/reaction", response_model=ReactionOut, responses=_NOT_FOUND)
async def react_comment(
    comment_id: uuid.UUID, body: ReactionIn, db: Db, user: User
) -> ReactionOut:
    return await service.react(db, user.id, "comment", comment_id, body.kind)


@router.delete("/comments/{comment_id}/reaction", response_model=ReactionOut, responses=_NOT_FOUND)
async def unreact_comment(comment_id: uuid.UUID, db: Db, user: User) -> ReactionOut:
    return await service.unreact(db, user.id, "comment", comment_id)
