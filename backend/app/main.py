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
from fastapi.exceptions import RequestValidationError

from app.core.exception_handlers import (
    validation_exception_handler
)

from app.routers.auth import (
    router as auth_router
)
from app.routers.browser_auth import (
    router as browser_auth_router
)
from app.routers.dataset import (
    router as dataset_router
)
from app.routers.analysis import router as analysis_router
from app.routers.experiments import router as experiments_router
from app.routers.registered_models import (
    router as registered_models_router
)
from app.routers.predictions import (
    router as predictions_router
)
from app.routers.dashboard import (
    router as dashboard_router
)

settings = get_settings()

logger = logging.getLogger(__name__)


def validate_production_configuration() -> None:
    """Reject invalid essential production configuration."""

    if settings.environment != "production":
        return

    _ = settings.database_url
    _ = settings.jwt_signing_key


validate_production_configuration()


app = FastAPI(
    title=f"{settings.app_name} API",
    description=settings.app_description,
    version=settings.app_version,
    docs_url=(
        None
        if settings.environment == "production"
        else "/docs"
    ),
    redoc_url=(
        None
        if settings.environment == "production"
        else "/redoc"
    ),
    openapi_url=(
        None
        if settings.environment == "production"
        else "/openapi.json"
    ),
)
# Register centralized exception handlers

app.add_exception_handler(
    RequestValidationError,
    validation_exception_handler
)


# Register application routers

app.include_router(auth_router)
app.include_router(browser_auth_router)

app.include_router(dataset_router)
app.include_router(analysis_router)
app.include_router(experiments_router)
app.include_router(registered_models_router)
app.include_router(predictions_router)
app.include_router(dashboard_router)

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