"""Request and response models of the guides module."""

import uuid
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from montaro_api.modules.guides.schema import (
    MAX_AREAS,
    MAX_BIO,
    MAX_CERTIFICATIONS,
    MAX_URL,
)

Language = Literal["ro", "en", "hu", "de", "fr", "it", "es", "uk", "ru", "sr"]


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


class GuideProfileIn(BaseModel):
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
    certifications_text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CERTIFICATIONS),
    ]
    contact_url: Annotated[
        str | None,
        StringConstraints(strip_whitespace=True, max_length=MAX_URL),
        AfterValidator(_blank_to_none),
        AfterValidator(_http_url),
    ] = None
    # Private until the guide chooses to publish it.
    public: bool = False


class AreaRef(BaseModel):
    id: uuid.UUID
    name: str


class GuideSummary(BaseModel):
    user_id: uuid.UUID
    display_name: str
    languages: list[Language]
    areas: list[AreaRef]


class GuideProfile(GuideSummary):
    bio: str | None
    certifications_text: str
    contact_url: str | None
    public: bool
    updated_at: datetime
