"""Request and response bodies of the mobile endpoints."""

from pydantic import BaseModel, Field

from montaro_api.modules.auth.schemas import Me

TOKEN_MAX = 8192


class GoogleTokenRequest(BaseModel):
    id_token: str = Field(min_length=1, max_length=TOKEN_MAX)


class AppleTokenRequest(BaseModel):
    identity_token: str = Field(min_length=1, max_length=TOKEN_MAX)
    full_name: str | None = Field(default=None, max_length=200)


class TokenResponse(BaseModel):
    user: Me
    token: str
