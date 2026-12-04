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


class ReadinessResponse(BaseModel):
    status: Literal["ready"] = Field(
        description="Application readiness status"
    )

    database: Literal["connected"] = Field(
        description="Database connectivity status"
    )


class ErrorResponse(BaseModel):
    detail: str = Field(
        description="Human-readable error message"
    )