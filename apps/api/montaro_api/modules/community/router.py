"""Community: `/api/v1/community`. Every endpoint needs a signed-in user (401 otherwise)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.trust.dependencies import require_trust_quota
from montaro_api.modules.trust.service import TrustQuota
from montaro_api.modules.community import post_photos, service
from montaro_api.modules.photos import service as photos_service
from montaro_api.modules.community.clubs_router import router as clubs_router
from montaro_api.modules.community.friends_router import router as friends_router
from montaro_api.modules.community.messages_router import router as messages_router
from montaro_api.modules.community.partners_router import router as partners_router
from montaro_api.modules.community.profiles_router import router as profiles_router
from montaro_api.modules.community.safety_router import router as safety_router
from montaro_api.modules.community.schemas import (
    Comment,
    CommentCreate,
    CommentPage,
    FeedScope,
    FollowedPage,
    FollowOut,
    GridPage,
    PhotoOrderIn,
    PhotoUploadIn,
    PhotoUploadOut,
    PlaceKind,
    PlaceRef,
    Post,
    PostCreate,
    PostPage,
    PostPatch,
    PostPhotoIn,
    ReactionIn,
    ReactionOut,
    SaveOut,
)

router = APIRouter(prefix="/community", tags=["community"])
router.include_router(safety_router)  # rules, blocks and mutes (#1341)
router.include_router(profiles_router)  # public profile and showcase (#1337)
router.include_router(messages_router)  # chats (#1339)
router.include_router(friends_router)  # friends (#1374)
router.include_router(clubs_router)  # clubs and forum (#1338)
router.include_router(partners_router)  # tour partners and "Thank you, hiker" (#1340)

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]
Quota = Annotated[TrustQuota, Depends(require_trust_quota("photo"))]

_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    404: {"description": "not_found (also for a post the caller may not see)"}
}


@router.post("/posts", response_model=Post, status_code=201)
async def create_post(body: PostCreate, db: Db, user: User, quota: Quota) -> Post:
    """Creates a post. An activity post shares only what the author turned on. `photos` (up to
    10, uploaded first with `POST /photo-uploads`) are processed before the post is saved: if one
    fails, the answer is `422 photo_rejected` and no post is made."""
    if body.photos:
        await _check_photo_texts(db, user.id, quota, body.photos)
    return await service.create_post(db, user.id, body, user.locale)


async def _check_photo_texts(
    db: Database, user_id: uuid.UUID, quota: TrustQuota, items: list[PostPhotoIn]
) -> None:
    await photos_service.require_verified(db, user_id)
    for item in items:
        quota.check_links(item.caption, item.alt_text)


@router.post("/photo-uploads", response_model=PhotoUploadOut, status_code=201)
async def create_photo_upload(
    body: PhotoUploadIn, db: Db, user: User, quota: Quota
) -> PhotoUploadOut:
    """A presigned URL to PUT one photo (JPEG, PNG, WebP or HEIC, up to 20 MB). Then send its
    `upload_id` in `photos` of a new post or to `POST /posts/{id}/photos`. EXIF is dropped."""
    upload, url = await post_photos.create_upload(db, user.id, body, quota)
    return PhotoUploadOut(upload_id=upload["_id"], upload_url=url, expires_at=upload["expires_at"])


@router.get("/photos", response_model=GridPage)
async def photo_grid(
    db: Db,
    user: User,
    page: Page,
    user_id: Annotated[uuid.UUID | None, Query()] = None,
    place_kind: Annotated[PlaceKind | None, Query()] = None,
    place_id: Annotated[uuid.UUID | None, Query()] = None,
) -> GridPage:
    """The photo grid: public photos of one person (`user_id`) or of one place (`place_kind` and
    `place_id`: a trail, peak or hut), newest first."""
    if (place_kind is None) != (place_id is None):
        raise AppError(
            "validation_error", 422, "The request is not valid.",
            {"fields": [{"field": "place_id", "issue": "kind_and_id_together"}]},
        )  # fmt: skip
    place = PlaceRef(kind=place_kind, id=place_id) if place_kind and place_id else None
    return await service.photo_grid(db, page, user.locale, user_id, place)


@router.post(
    "/posts/{post_id}/photos", response_model=Post, status_code=201, responses=_NOT_FOUND
)
async def add_photo(
    post_id: uuid.UUID, body: PostPhotoIn, db: Db, user: User, quota: Quota
) -> Post:
    """Adds an uploaded photo at the end of the caller's own post (at most 10). A file that
    cannot be used answers `422 photo_rejected` and changes nothing."""
    await _check_photo_texts(db, user.id, quota, [body])
    return await service.add_photo(db, user.id, post_id, body, user.locale)


@router.put("/posts/{post_id}/photos/order", response_model=Post, responses=_NOT_FOUND)
async def reorder_photos(post_id: uuid.UUID, body: PhotoOrderIn, db: Db, user: User) -> Post:
    """The new order: every photo id of the post, once."""
    return await service.reorder_photos(db, user.id, post_id, body.photo_ids, user.locale)


@router.delete("/posts/{post_id}/photos/{photo_id}", response_model=Post, responses=_NOT_FOUND)
async def remove_photo(post_id: uuid.UUID, photo_id: uuid.UUID, db: Db, user: User) -> Post:
    """Removes a photo of the caller's own post and deletes its files."""
    return await service.remove_photo(db, user.id, post_id, photo_id, user.locale)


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
