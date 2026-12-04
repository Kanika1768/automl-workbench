import logging

from fastapi import FastAPI, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.database import get_engine
from app.schemas.common import (
    RootResponse,
    HealthResponse,
    ReadinessResponse,
    ErrorResponse
)


settings = get_settings()

logger = logging.getLogger(__name__)


app = FastAPI(
    title=f"{settings.app_name} API",
    description=settings.app_description,
    version=settings.app_version
)


@app.get(
    "/",
    response_model=RootResponse,
    tags=["General"]
)
def root() -> RootResponse:
    return RootResponse(
        name=settings.app_name,
        version=settings.app_version,
        message=f"Welcome to {settings.app_name} API"
    )


@app.get(
    "/health",
    response_model=HealthResponse,
    tags=["Health"]
)
def health_check() -> HealthResponse:
    return HealthResponse(status="healthy")


@app.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={
        503: {
            "model": ErrorResponse,
            "description": "Database unavailable"
        }
    },
    tags=["Health"]
)
def readiness_check() -> ReadinessResponse:

    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))

    except (SQLAlchemyError, ValueError):
        logger.warning("Database readiness check failed.")

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unavailable."
        ) from None

    return ReadinessResponse(
        status="ready",
        database="connected"
    )