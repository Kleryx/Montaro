"""Who can see a user's content. Everything is private unless the user chooses otherwise."""

from enum import StrEnum


class Visibility(StrEnum):
    PRIVATE = "private"
    LINK = "link"
    PUBLIC = "public"


DEFAULT_VISIBILITY = Visibility.PRIVATE
