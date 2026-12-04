
from typing import Literal

from pydantic import BaseModel, Field


class RootResponse(BaseModel):
    name: str = Field(description="Application name")
    version: str = Field(description="Current API version")
    message: str = Field(description="Welcome message")


class HealthResponse(BaseModel):
    status: Literal["healthy"] = Field(
        description="Application liveness status"
    )
