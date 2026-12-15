"""Request and response models of the auth module."""

from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field, model_validator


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
    avatar: str | None = None
    roles: list[RoleOut]
    created_at: str
    deletion_scheduled_at: str | None
    totp_enabled: bool


class AuthResponse(BaseModel):
    user: Me
    token: str | None = None


class MfaRequired(BaseModel):
    mfa_required: Literal[True] = True
    mfa_token: str


class MfaLoginRequest(BaseModel):
    mfa_token: Annotated[str, Field(min_length=1, max_length=200)]
    code: Annotated[str, Field(min_length=1, max_length=64)]


class TotpSetup(BaseModel):
    secret: str
    otpauth_url: str


class TotpEnableRequest(BaseModel):
    code: Annotated[str, Field(min_length=1, max_length=64)]


class RecoveryCodes(BaseModel):
    recovery_codes: list[str]


class TotpDisableRequest(BaseModel):
    password: Annotated[str, Field(min_length=1, max_length=1000)] | None = None
    confirm_email: EmailStr | None = None
    code: Annotated[str, Field(min_length=1, max_length=64)]

    @model_validator(mode="after")
    def exactly_one_proof(self) -> "TotpDisableRequest":
        if (self.password is None) == (self.confirm_email is None):
            raise ValueError("send either password or confirm_email")
        return self
