"""Guided tours: `/api/v1/group-tours` (the name of the route stays from #1040)."""

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.ratelimit import rate_limit
from montaro_api.core.security import CurrentUser, get_current_user, require_roles
from montaro_api.modules.group_tours import service
from montaro_api.modules.group_tours.service import TourFilters
from montaro_api.modules.group_tours.schemas import (
    DecisionIn,
    GuideStatus,
    JoinIn,
    Message,
    MessageIn,
    MessagePage,
    ReportIn,
    ReportPage,
    Tour,
    TourCreate,
    TourPage,
)

router = APIRouter(prefix="/group-tours", tags=["group-tours"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Moderator = Annotated[CurrentUser, Depends(require_roles("moderator", "admin"))]
Paging = Annotated[PageParams, Depends(page_params)]

_ERRORS: dict[int | str, dict[str, Any]] = {
    403: {"description": "not_a_participant, when the action is for the people on the tour"},
    404: {"description": "not_found"},
}
_CREATE_ERRORS: dict[int | str, dict[str, Any]] = {
    403: {"description": "guide_verification_required: only verified guides create tours"},
    404: {"description": "not_found: the trail or the plan does not exist"},
}


@router.post("", response_model=Tour, status_code=201, responses=_CREATE_ERRORS)
async def create(body: TourCreate, db: Db, user: User) -> Tour:
    """Creates a tour as a draft, or published with `publish: true`. Only a guide with an
    approved verification may: any other account gets 403 `guide_verification_required`."""
    return await service.create(db, user.id, body, user.locale)


@router.get("", response_model=TourPage)
async def list_public(
    db: Db,
    user: User,
    page: Paging,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    area_id: Annotated[uuid.UUID | None, Query()] = None,
    free: Annotated[bool, Query()] = False,
    price_max: Annotated[float | None, Query(ge=0, le=100000)] = None,
    currency: Annotated[str, Query(pattern="^(RON|EUR)$")] = "RON",
    seats: Annotated[bool, Query(description="Only tours with free seats")] = False,
    organizer_id: Annotated[uuid.UUID | None, Query()] = None,
) -> TourPage:
    """Published tours that have not started yet, soonest first, with optional filters."""
    filters = TourFilters(
        date_from=date_from,
        date_to=date_to,
        area_id=area_id,
        free=free,
        price_max=price_max,
        currency=currency,
        seats=seats,
        organizer_id=organizer_id,
    )
    return await service.list_public(db, user.id, page, user.locale, filters)


@router.get("/guide-status", response_model=GuideStatus)
async def guide_status(db: Db, user: User) -> GuideStatus:
    """Whether the caller is a verified guide, so the interface offers the creation of tours."""
    return await service.guide_status(db, user.id)


@router.get("/mine", response_model=TourPage)
async def list_mine(db: Db, user: User) -> TourPage:
    """The tours the caller organizes or asked a seat on."""
    return await service.list_mine(db, user.id, user.locale)


# Moderators' routes are declared before `/{tour_id}` so that they are never read as an id.
@router.get("/moderation/reports", response_model=ReportPage)
async def moderation_reports(db: Db, moderator: Moderator) -> ReportPage:
    return await service.list_reports(db)


@router.post("/moderation/decisions", status_code=204)
async def moderation_decision(body: DecisionIn, db: Db, moderator: Moderator) -> Response:
    await service.decide(db, body)
    return Response(status_code=204)


@router.get("/{tour_id}", response_model=Tour, responses=_ERRORS)
async def read(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await service.get(db, tour_id, user.id, user.locale)


@router.delete("/{tour_id}", status_code=204, responses=_ERRORS)
async def delete(tour_id: uuid.UUID, db: Db, user: User) -> Response:
    """The organizer deletes the tour with its chat."""
    await service.delete(db, user.id, tour_id)
    return Response(status_code=204)


@router.post("/{tour_id}/publish", response_model=Tour, responses=_ERRORS)
async def publish(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await service.publish(db, user.id, tour_id, user.locale)


@router.post("/{tour_id}/unpublish", response_model=Tour, responses=_ERRORS)
async def unpublish(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await service.unpublish(db, user.id, tour_id, user.locale)


@router.post("/{tour_id}/cancel", response_model=Tour, responses=_ERRORS)
async def cancel(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await service.cancel(db, user.id, tour_id, user.locale)


@router.post(
    "/{tour_id}/join",
    response_model=Tour,
    responses={**_ERRORS, 422: {"description": "tour_full or tour_started"}},
)
async def join(tour_id: uuid.UUID, body: JoinIn, db: Db, user: User) -> Tour:
    """Asks for a seat with the level the person declares; the guide confirms or declines.
    422 `tour_full` when no seat is left."""
    return await service.join(db, user.id, tour_id, body, user.locale)


@router.delete("/{tour_id}/join", response_model=Tour, responses=_ERRORS)
async def leave(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await service.leave(db, user.id, tour_id, user.locale)


@router.post(
    "/{tour_id}/requests/{person_id}/confirm",
    response_model=Tour,
    responses={**_ERRORS, 409: {"description": "request_not_pending"}, 422: {"description": "tour_full"}},
)
async def confirm_request(tour_id: uuid.UUID, person_id: uuid.UUID, db: Db, user: User) -> Tour:
    """The guide confirms a request: a seat is taken and the person enters the chat."""
    return await service.confirm_request(db, user.id, tour_id, person_id, user.locale)


@router.post(
    "/{tour_id}/requests/{person_id}/decline",
    response_model=Tour,
    responses={**_ERRORS, 409: {"description": "request_not_pending"}},
)
async def decline_request(tour_id: uuid.UUID, person_id: uuid.UUID, db: Db, user: User) -> Tour:
    """The guide declines a request: no seat is taken."""
    return await service.decline_request(db, user.id, tour_id, person_id, user.locale)


@router.get("/{tour_id}/messages", response_model=MessagePage, responses=_ERRORS)
async def list_messages(tour_id: uuid.UUID, db: Db, user: User, page: Paging) -> MessagePage:
    return await service.list_messages(db, user.id, tour_id, page)


@router.post(
    "/{tour_id}/messages",
    response_model=Message,
    status_code=201,
    responses=_ERRORS,
    dependencies=[Depends(rate_limit("group-tour-chat", 20, 60))],
)
async def post_message(tour_id: uuid.UUID, body: MessageIn, db: Db, user: User) -> Message:
    return await service.post_message(db, user.id, tour_id, body)


@router.post(
    "/{tour_id}/reports",
    status_code=204,
    responses=_ERRORS,
    dependencies=[Depends(rate_limit("group-tour-report", 10, 3600))],
)
async def report_tour(tour_id: uuid.UUID, body: ReportIn, db: Db, user: User) -> Response:
    """Reports the tour to moderators."""
    await service.report(db, user.id, tour_id, body)
    return Response(status_code=204)


@router.post(
    "/{tour_id}/messages/{message_id}/reports",
    status_code=204,
    responses=_ERRORS,
    dependencies=[Depends(rate_limit("group-tour-report", 10, 3600))],
)
async def report_message(
    tour_id: uuid.UUID, message_id: uuid.UUID, body: ReportIn, db: Db, user: User
) -> Response:
    """Reports a chat message to moderators."""
    await service.report(db, user.id, tour_id, body, message_id)
    return Response(status_code=204)
