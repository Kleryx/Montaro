from pydantic import BaseModel


class Pace(BaseModel):
    factor: float | None
    based_on: int
    activity_type: str
