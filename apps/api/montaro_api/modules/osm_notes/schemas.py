"""Request and response bodies of `POST /api/v1/osm-notes`."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

MIN_TEXT = 20
MAX_TEXT = 1000


class OsmNoteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lon: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
    lat: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=MIN_TEXT, max_length=MAX_TEXT)
    ]
    trail_slug: str | None = None


class OsmNoteOut(BaseModel):
    note_id: int
    url: str
