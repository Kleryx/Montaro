"""Request and response models of the auth module."""

from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    # Length and the common-password list are checked in the service (`422 weak_password`).
    password: Annotated[str, Field(max_length=1000)]
    display_name: Annotated[str, Field(min_length=2, max_length=50)]
    locale: Literal["ro", "en"]
    accepted_terms_version: Annotated[str, Field(min_length=1, max_length=50)]


class VerifyEmailRequest(BaseModel):
    token: Annotated[str, Field(min_length=1, max_length=200)]


class EmailRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: Annotated[str, Field(min_length=1, max_length=200)]
    # Length and the common-password list are checked in the service (`422 weak_password`).
    password: Annotated[str, Field(max_length=1000)]


class LoginRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=1, max_length=1000)]


class RoleScope(BaseModel):
    type: str
    id: str


class RoleOut(BaseModel):
    role: str
    scope: RoleScope | None


class Me(BaseModel):
    id: str
    email: str
    email_verified: bool
    display_name: str
    locale: str
    roles: list[RoleOut]
    created_at: str
    deletion_scheduled_at: str | None
    totp_enabled: bool


class AuthResponse(BaseModel):
    user: Me
    token: str | None = None
