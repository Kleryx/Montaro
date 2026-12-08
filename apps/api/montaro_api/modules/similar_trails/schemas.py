"""Response body of `GET /api/v1/trails/{slug}/similar`."""

from pydantic import BaseModel

from montaro_api.modules.trails.schemas import TrailSummary


class SimilarTrails(BaseModel):
    items: list[TrailSummary]
