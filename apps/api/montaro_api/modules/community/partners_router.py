"""Tour partners and "Thank you, hiker": mounted under `/api/v1/community` by `router.py`."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.community import partners, thanks
from montaro_api.modules.community.partners_schemas import (
    DecisionIn,
    JoinRequest,
    JoinRequestIn,
    JoinRequestPage,
    JournalEntry,
    JournalEntryIn,
    JournalPage,
    ThanksIn,
    ThanksMine,
    ThanksOfUser,
    ThanksSettingsIn,
    ThanksState,
    ThanksStatusList,
    Tour,
    TourCreate,
    TourLevel,
    TourPage,
    TourPatch,
    TourScope,
)
from montaro_api.modules.photos import service as photos_service
from montaro_api.modules.trust.dependencies import require_trust_quota
from montaro_api.modules.trust.service import TrustQuota

router = APIRouter()

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Page = Annotated[PageParams, Depends(page_params)]
Quota = Annotated[TrustQuota, Depends(require_trust_quota("photo"))]

_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    404: {"description": "not_found (also for a tour the caller may not see)"}
}


@router.post("/tours", response_model=Tour, status_code=201)
async def create_tour(body: TourCreate, db: Db, user: User) -> Tour:
    """Announces a tour and looks for partners: a trail, a day, the wanted level, the free
    places. The meeting place is shown only to the people the author accepts."""
    return await partners.create_tour(db, user.id, body, user.locale)


@router.get("/tours", response_model=TourPage)
async def list_tours(
    db: Db,
    user: User,
    page: Page,
    scope: Annotated[TourScope, Query()] = "open",
    trail_id: Annotated[uuid.UUID | None, Query()] = None,
    level: Annotated[TourLevel | None, Query()] = None,
    county_id: Annotated[uuid.UUID | None, Query()] = None,
) -> TourPage:
    """`open`: upcoming tours with free places, soonest first. `mine`: the tours the caller
    announced or asked to join."""
    return await partners.list_tours(
        db, user.id, page, user.locale,
        scope=scope, trail_id=trail_id, level=level, county_id=county_id,
    )  # fmt: skip


@router.get("/tours/{tour_id}", response_model=Tour, responses=_NOT_FOUND)
async def read_tour(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    return await partners.get_tour(db, user.id, tour_id, user.locale)


@router.patch("/tours/{tour_id}", response_model=Tour, responses=_NOT_FOUND)
async def patch_tour(tour_id: uuid.UUID, body: TourPatch, db: Db, user: User) -> Tour:
    """The author changes the post, closes or cancels it, or turns the shared journal on."""
    return await partners.update_tour(db, user.id, tour_id, body, user.locale)


@router.delete("/tours/{tour_id}", status_code=204, responses=_NOT_FOUND)
async def delete_tour(tour_id: uuid.UUID, db: Db, user: User) -> Response:
    await partners.delete_tour(db, user.id, tour_id)
    return Response(status_code=204)


@router.post("/tours/{tour_id}/requests", response_model=Tour, status_code=201, responses=_NOT_FOUND)
async def request_join(tour_id: uuid.UUID, body: JoinRequestIn, db: Db, user: User) -> Tour:
    """Asks to join. The author decides; until then nothing private is shown."""
    return await partners.request_join(db, user.id, tour_id, body.message, user.locale)


@router.delete("/tours/{tour_id}/requests/me", response_model=Tour, responses=_NOT_FOUND)
async def withdraw_request(tour_id: uuid.UUID, db: Db, user: User) -> Tour:
    """Takes the request back, or leaves the tour (the place is freed)."""
    return await partners.withdraw(db, user.id, tour_id, user.locale)


@router.get("/tours/{tour_id}/requests", response_model=JoinRequestPage, responses=_NOT_FOUND)
async def list_requests(tour_id: uuid.UUID, db: Db, user: User, page: Page) -> JoinRequestPage:
    """For the author only."""
    return await partners.list_requests(db, user.id, tour_id, page)


@router.put(
    "/tours/{tour_id}/requests/{request_id}", response_model=JoinRequest, responses=_NOT_FOUND
)
async def decide_request(
    tour_id: uuid.UUID, request_id: uuid.UUID, body: DecisionIn, db: Db, user: User
) -> JoinRequest:
    """The author accepts (`409 tour_full` when no place is left) or declines."""
    return await partners.decide(db, user.id, tour_id, request_id, body.status)


@router.get("/tours/{tour_id}/journal", response_model=JournalPage, responses=_NOT_FOUND)
async def list_journal(tour_id: uuid.UUID, db: Db, user: User, page: Page) -> JournalPage:
    """The shared journal: only for the author and the accepted people, and only when the
    author turned it on (`409 journal_disabled` otherwise)."""
    return await partners.list_journal(db, user.id, tour_id, page, user.locale)


@router.post(
    "/tours/{tour_id}/journal", response_model=JournalEntry, status_code=201, responses=_NOT_FOUND
)
async def add_entry(
    tour_id: uuid.UUID, body: JournalEntryIn, db: Db, user: User, quota: Quota
) -> JournalEntry:
    """A note and/or up to 4 photos (uploaded first with `POST /photo-uploads`)."""
    if body.photos:
        await photos_service.require_verified(db, user.id)
        for item in body.photos:
            quota.check_links(item.caption, item.alt_text)
    return await partners.add_entry(db, user.id, tour_id, body.text, body.photos, user.locale)


@router.delete(
    "/tours/{tour_id}/journal/{entry_id}", status_code=204, responses=_NOT_FOUND
)
async def delete_entry(tour_id: uuid.UUID, entry_id: uuid.UUID, db: Db, user: User) -> Response:
    await partners.delete_entry(db, user.id, tour_id, entry_id)
    return Response(status_code=204)


# --- Thank you, hiker ---------------------------------------------------------------------------


@router.post("/thanks", response_model=ThanksState, status_code=201)
async def give_thanks(body: ThanksIn, db: Db, user: User) -> ThanksState:
    """A "Thank you, hiker" for a trail report or a marking report that is not the caller's own."""
    return await thanks.thank(db, user.id, body.kind, body.report_id)


@router.delete("/thanks/{report_id}", response_model=ThanksState)
async def take_thanks_back(report_id: uuid.UUID, db: Db, user: User) -> ThanksState:
    return await thanks.unthank(db, user.id, report_id)


@router.get("/thanks/status", response_model=ThanksStatusList)
async def thanks_status(
    db: Db, user: User, report_ids: Annotated[list[uuid.UUID], Query(max_length=50)]
) -> ThanksStatusList:
    """Which of these reports the caller thanked, and which are their own. No counts."""
    return await thanks.statuses(db, user.id, report_ids)


@router.get("/thanks/me", response_model=ThanksMine)
async def my_thanks(db: Db, user: User) -> ThanksMine:
    return await thanks.mine(db, user.id)


@router.put("/thanks/settings", response_model=ThanksMine)
async def thanks_settings(body: ThanksSettingsIn, db: Db, user: User) -> ThanksMine:
    """Show the number of thanks received on the profile (off until the person turns it on)."""
    return await thanks.set_show(db, user.id, body.show_on_profile)


@router.get("/thanks/users/{user_id}", response_model=ThanksOfUser)
async def thanks_of_user(user_id: uuid.UUID, db: Db, user: User) -> ThanksOfUser:
    return await thanks.of_user(db, user.id, user_id)
