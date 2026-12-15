"""Request and response models of the account module."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator

DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=50)]


class UpdateProfileRequest(BaseModel):
    """Only the fields that are sent change; unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")

    display_name: DisplayName | None = None
    locale: Literal["ro", "en"] | None = None

    @model_validator(mode="before")
    @classmethod
    def no_nulls(cls, data: Any) -> Any:
        """A field is either sent with a value or left out; `null` is not "unchanged"."""
        if isinstance(data, dict) and any(value is None for value in data.values()):
            raise ValueError("fields cannot be null")
        return data


class AvatarRequest(BaseModel):
    """`avatar` is one of the fixed ids, or `null` to go back to no avatar. Other ids give 422."""

    model_config = ConfigDict(extra="forbid")

    avatar: Literal[
        "01-drumet", "02-varf", "03-indicator", "04-capra", "05-cabana", "06-padure",
        "07-alpinist", "08-floare", "09-cort", "10-telecabina", "11-lup", "12-vultur",
        "13-pietre", "14-rau", "15-poteca",
    ] | None  # fmt: skip


class ChangeEmailRequest(BaseModel):
    new_email: EmailStr
    # Accounts with a password send `password`; accounts created only with Google/Apple have none
    # and send `confirm_email` (their current address) instead. The service checks which applies.
    password: Annotated[str, Field(max_length=1000)] | None = None
    confirm_email: EmailStr | None = None


class ConfirmEmailRequest(BaseModel):
    token: Annotated[str, Field(min_length=1, max_length=200)]


class ChangePasswordRequest(BaseModel):
    current_password: Annotated[str, Field(min_length=1, max_length=1000)]
    # Length and the common-password list are checked in the service (`422 weak_password`).
    new_password: Annotated[str, Field(max_length=1000)]


class SessionOut(BaseModel):
    id: str
    created_at: datetime
    last_seen_at: datetime
    user_agent: str | None
    current: bool


class SessionList(BaseModel):
    items: list[SessionOut]


LayerId = Annotated[str, StringConstraints(pattern=r"^[a-z_]{1,40}(:[a-z_]{1,40})?$")]


SymbolId = Annotated[str, StringConstraints(pattern=r"^[a-z_]{1,40}$")]


class HiddenSymbols(BaseModel):
    """What the user unchecked in the legend's edit mode; nothing saved means everything is shown."""

    model_config = ConfigDict(extra="forbid")

    shapes: list[SymbolId] = Field(default_factory=list, max_length=20)
    colors: list[SymbolId] = Field(default_factory=list, max_length=20)
    poi: list[SymbolId] = Field(default_factory=list, max_length=60)


class MapPreferences(BaseModel):
    """The map settings of a logged-in user: base map and layer switches (owner, 12.12.2026)."""

    model_config = ConfigDict(extra="forbid")

    basemap: Literal["map", "winter", "hybrid"] | None = None
    layers: dict[LayerId, bool] = Field(default_factory=dict, max_length=60)
    hidden: HiddenSymbols | None = None


class WeatherPreferences(BaseModel):
    """Whether the user left the weather band of `/explore` open (`None`: never chosen)."""

    model_config = ConfigDict(extra="forbid")

    open: bool | None = None
