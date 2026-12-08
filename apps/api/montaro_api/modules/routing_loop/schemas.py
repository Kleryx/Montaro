"""Request and response bodies of `POST /api/v1/routing/loop`."""

from pydantic import BaseModel, ConfigDict, Field

from montaro_api.modules.routing.schemas import Profile, RouteResponse, Waypoint

MIN_LENGTH_M = 3000
MAX_LENGTH_M = 40000


class LoopRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: Waypoint
    target_length_m: int = Field(ge=MIN_LENGTH_M, le=MAX_LENGTH_M)
    profile: Profile = "hiking"
    seed: int = Field(default=0, ge=0, le=1_000_000)


class LoopResponse(RouteResponse):
    # Relative difference between the loop length and the requested one, in percent (1 decimal).
    loop_length_deviation_pct: float
