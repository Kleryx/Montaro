"""/api/v1/me: schedule the account deletion (30-day grace period) and cancel it."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.data_deletion import service
from montaro_api.modules.data_deletion.schemas import DeleteAccountRequest, DeletionScheduled

router = APIRouter(prefix="/me", tags=["data_deletion"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.delete("", status_code=202, response_model=DeletionScheduled)
async def delete_account(body: DeleteAccountRequest, db: Db, user: User) -> DeletionScheduled:
    when = await service.schedule_deletion(db, user.id, body.password, body.confirm_email)
    return DeletionScheduled(scheduled_deletion_at=service.iso(when))


@router.post("/cancel-deletion", status_code=204)
async def cancel_deletion(db: Db, user: User) -> Response:
    await service.cancel_deletion(db, user.id)
    return Response(status_code=204)
