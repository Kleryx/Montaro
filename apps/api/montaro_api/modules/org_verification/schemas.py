"""Request and response models of the organization verification module."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, StringConstraints

from montaro_api.core.pagination import Page

OrgType = Literal["park_admin", "hut_keeper", "guide", "salvamont", "club"]
Status = Literal["pending", "approved", "rejected"]
ScopeType = Literal["area", "poi"]


class OrgRequestIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_type: OrgType
    org_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=200)]
    scope_type: ScopeType | None = None
    scope_id: uuid.UUID | None = None
    proof_url: Annotated[AnyHttpUrl, Field(max_length=500)] | None = None
    message: Annotated[str | None, Field(max_length=1000)] = None


class RejectIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class ScopeOut(BaseModel):
    type: ScopeType
    id: uuid.UUID
    name: str | None


class OrgRequestOut(BaseModel):
    id: uuid.UUID
    org_type: OrgType
    org_name: str
    scope: ScopeOut | None
    proof_url: str | None
    message: str | None
    status: Status
    decided_at: datetime | None
    note: str | None
    created_at: datetime


class OrgRequestList(BaseModel):
    items: list[OrgRequestOut]


class ApplicantOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str


class AdminOrgRequestOut(OrgRequestOut):
    user: ApplicantOut | None
    decided_by: uuid.UUID | None
    notified: bool | None


AdminOrgRequestPage = Page[AdminOrgRequestOut]
