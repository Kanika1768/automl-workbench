
from fastapi import FastAPI

from app.config import get_settings
from app.schemas.common import RootResponse, HealthResponse


settings = get_settings()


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
