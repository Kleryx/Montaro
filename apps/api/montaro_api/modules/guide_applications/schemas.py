"""Request and response models of the guide applications module."""

import uuid
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from montaro_api.core.pagination import Page
from montaro_api.modules.guide_applications.schema import (
    MAX_ATTESTATION_BYTES,
    MAX_AREAS,
    MAX_BIO,
    MAX_LABEL,
    MAX_NOTE,
    MAX_URL,
    MAX_YEARS,
)

Language = Literal["ro", "en", "hu", "de", "fr", "it", "es", "uk", "ru", "sr"]
Status = Literal["uploading", "pending", "approved", "rejected", "revoked"]
AttestationType = Literal["application/pdf", "image/jpeg", "image/png"]


def _http_url(value: str | None) -> str | None:
    """Only absolute http(s) links: a contact link must never run script or open a local file."""
    if value is None:
        return None
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.netloc or " " in value:
        raise ValueError("contact_url must be an absolute http(s) URL")
    return value


def _unique[T](values: list[T]) -> list[T]:
    if len(set(values)) != len(values):
        raise ValueError("values must be unique")
    return values


def _blank_to_none(value: str | None) -> str | None:
    return value or None


class AttestationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_type: AttestationType
    size_bytes: Annotated[int, Field(ge=1, le=MAX_ATTESTATION_BYTES)]


class GuideApplicationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)
    ]
    bio: Annotated[
        str | None,
        StringConstraints(strip_whitespace=True, max_length=MAX_BIO),
        AfterValidator(_blank_to_none),
    ] = None
    languages: Annotated[list[Language], Field(min_length=1, max_length=7), AfterValidator(_unique)]
    area_ids: Annotated[list[uuid.UUID], Field(max_length=MAX_AREAS), AfterValidator(_unique)] = []
    years_experience: Annotated[int, Field(ge=0, le=MAX_YEARS)]
    certification_label: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_LABEL)
    ]
    contact_url: Annotated[
        str | None,
        StringConstraints(strip_whitespace=True, max_length=MAX_URL),
        AfterValidator(_blank_to_none),
        AfterValidator(_http_url),
    ] = None
    # The contact is shown on the public page only when the guide says so.
    contact_public: bool = False
    # Public only after verification, and only when the guide keeps it published.
    published: bool = True
    attestation: AttestationIn


class VisibilityIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    published: bool


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_NOTE)]


class AreaRef(BaseModel):
    id: uuid.UUID
    name: str


class UploadTicket(BaseModel):
    upload_url: str
    expires_at: datetime


class OwnApplication(BaseModel):
    id: uuid.UUID
    display_name: str
    bio: str | None
    languages: list[Language]
    areas: list[AreaRef]
    years_experience: int
    certification_label: str
    contact_url: str | None
    contact_public: bool
    published: bool
    status: Status
    verified_at: datetime | None
    decided_at: datetime | None
    note: str | None
    created_at: datetime


class CreatedApplication(BaseModel):
    application: OwnApplication
    upload: UploadTicket


class OwnApplicationList(BaseModel):
    items: list[OwnApplication]


class ApplicantOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str


class AdminApplication(OwnApplication):
    user: ApplicantOut | None
    attestation_content_type: str | None
    attestation_size_bytes: int | None
    decided_by: uuid.UUID | None
    verification_note: str | None


AdminApplicationPage = Page[AdminApplication]


class AttestationLink(BaseModel):
    url: str
    content_type: str
    expires_at: datetime


class VerifiedGuide(BaseModel):
    """What the public sees: no attestation, and a contact only when the guide chose to share it."""

    id: uuid.UUID
    display_name: str
    bio: str | None
    languages: list[Language]
    areas: list[AreaRef]
    years_experience: int
    certification_label: str
    contact_url: str | None
    verified_at: datetime


VerifiedGuidePage = Page[VerifiedGuide]
