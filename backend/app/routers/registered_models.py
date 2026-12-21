
import logging

from contextlib import ExitStack
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response,
    status,
)

from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings, get_settings

from app.dependencies import (
    CurrentUser,
    DatabaseSession,
)

from app.schemas.common import ErrorResponse

from app.schemas.registered_model import (
    RegisteredModelResponse,
    RegisteredModelListResponse,
)

from app.services import registered_model as registry_service

from app.services.registered_model import (
    RegisteredModelNotFoundError,
    InvalidModelRegistrationError,
    ModelRegistryPersistenceError,
    RegisteredModelArtifactUnavailableError,
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/models",
    tags=["Model Registry"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
    },
)


ModelSettings = Annotated[
    Settings,
    Depends(get_settings),
]

# ============================================================
# Response and exception helpers
# ============================================================


def prevent_caching(response: Response) -> None:
    """Prevent caching of private model responses."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


def model_not_found() -> HTTPException:
    """Return a consistent model lookup error."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Registered model not found.",
    )


def internal_error() -> HTTPException:
    """Return a sanitized internal server error."""

    logger.error("Model registry operation failed.")

    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Model registry operation could not be completed.",
    )


def artifact_unavailable() -> HTTPException:
    """Report an unavailable or corrupted model artifact."""

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Registered model artifact is unavailable.",
    )


def model_persistence_unavailable() -> HTTPException:
    """Report an uncertain model persistence outcome."""

    logger.error("Model registry persistence failed.")

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=(
            "Model deletion could not be confirmed. "
            "Check the model registry before retrying."
        ),
    )

# ============================================================
# Resource-safe artifact streaming
# ============================================================


class ModelArtifactStreamingResponse(StreamingResponse):
    """Stream an artifact and release its resources afterward."""

    def __init__(
        self,
        *args,
        resource_stack: ExitStack,
        **kwargs,
    ):
        self.resource_stack = resource_stack

        super().__init__(
            *args,
            **kwargs,
        )

    async def __call__(
        self,
        scope,
        receive,
        send,
    ):
        try:
            await super().__call__(
                scope,
                receive,
                send,
            )

        finally:
            self.resource_stack.close()

# ============================================================
# Model registry endpoints
# ============================================================


@router.get(
    "",
    response_model=RegisteredModelListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
    },
    summary="List owned registered models",
)
def list_registered_models(
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
    experiment_id: Annotated[
        UUID | None,
        Query(),
    ] = None,
    limit: Annotated[
        int,
        Query(ge=1, le=100),
    ] = 20,
    offset: Annotated[
        int,
        Query(ge=0, le=2_147_483_647),
    ] = 0,
) -> RegisteredModelListResponse:
    """Return paginated registered models belonging to the user."""

    try:
        result = registry_service.list_registered_models(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
            limit=limit,
            offset=offset,
        )

    except RegisteredModelNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Experiment not found.",
        ) from None

    except (
        SQLAlchemyError,
        ValidationError,
        InvalidModelRegistrationError,
    ):
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "/{model_id}",
    response_model=RegisteredModelResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
    },
    summary="Retrieve registered model details",
)
def get_registered_model(
    model_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> RegisteredModelResponse:
    """Retrieve detailed metadata for an owned registered model."""

    try:
        result = registry_service.get_registered_model(
            db=db,
            user_id=current_user.id,
            model_id=model_id,
        )

    except RegisteredModelNotFoundError:
        raise model_not_found() from None

    except (
        SQLAlchemyError,
        ValidationError,
        InvalidModelRegistrationError,
    ):
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "/{model_id}/download",
    response_class=StreamingResponse,
    status_code=status.HTTP_200_OK,
    responses={
        200: {
            "description": "Verified model artifact",
            "content": {
                "application/octet-stream": {
                    "schema": {
                        "type": "string",
                        "format": "binary",
                    },
                },
            },
        },
        404: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="Download a verified model artifact",
)
def download_registered_model(
    model_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: ModelSettings,
) -> StreamingResponse:
    """Download an owned and integrity-verified fitted pipeline."""

    try:
        metadata = (
            registry_service.get_model_download_metadata(
                db=db,
                user_id=current_user.id,
                model_id=model_id,
            )
        )

        # Release the read-only database transaction
        # before verifying and streaming the artifact.
        db.rollback()

    except RegisteredModelNotFoundError:
        raise model_not_found() from None

    except (
        SQLAlchemyError,
        ValidationError,
        InvalidModelRegistrationError,
    ):
        raise internal_error() from None

    resources = ExitStack()

    try:
        source = resources.enter_context(
            registry_service.open_registered_model_download(
                metadata=metadata,
                settings=settings,
            )
        )

        response = ModelArtifactStreamingResponse(
            registry_service.iter_model_download_chunks(
                source
            ),
            resource_stack=resources,
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": (
                    f'attachment; filename="'
                    f'{metadata.download_filename}"'
                ),
                "Content-Length": str(
                    metadata.artifact_size_bytes
                ),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-store",
                "Pragma": "no-cache",
            },
        )

        return response

    except RegisteredModelArtifactUnavailableError:
        resources.close()

        raise artifact_unavailable() from None

    except BaseException:
        resources.close()

        raise

@router.delete(
    "/{model_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        404: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="Delete a registered model",
)
def delete_registered_model(
    model_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: ModelSettings,
) -> Response:
    """Delete an owned model while preserving training history."""

    try:
        registry_service.delete_registered_model(
            db=db,
            user_id=current_user.id,
            model_id=model_id,
            settings=settings,
        )

    except RegisteredModelNotFoundError:
        raise model_not_found() from None

    except ModelRegistryPersistenceError:
        raise model_persistence_unavailable() from None

    except SQLAlchemyError:
        raise internal_error() from None

    response = Response(
        status_code=status.HTTP_204_NO_CONTENT,
    )

    prevent_caching(response)

    return response
