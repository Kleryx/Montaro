"""Request and response models of the data_deletion module."""

from typing import Annotated

from pydantic import BaseModel, Field


class DeleteAccountRequest(BaseModel):
    """`password` for accounts with a password; `confirm_email` for accounts without one."""

    password: Annotated[str | None, Field(max_length=1000)] = None
    confirm_email: Annotated[str | None, Field(max_length=320)] = None


class DeletionScheduled(BaseModel):
    scheduled_deletion_at: str
