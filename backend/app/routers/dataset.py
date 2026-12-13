import logging

from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status
)

from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings, get_settings

from app.dependencies import (
    DatabaseSession,
    CurrentUser
)

from app.schemas.common import ErrorResponse

from app.schemas.dataset import (
    DatasetResponse,
    DatasetListResponse,
    DatasetPreviewResponse
)

from app.services import dataset as dataset_service

from app.services.dataset import (
    DatasetNotFoundError,
    DatasetFileUnavailableError,
    DatasetInUseError,
)
from app.utils.csv_validator import CSVValidationError

from app.utils.dataset_storage import (
    DatasetStorageError,
    DatasetTooLargeError
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/datasets",
    tags=["Datasets"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse}
    }
)


DatasetSettings = Annotated[
    Settings,
    Depends(get_settings)
]


def prevent_caching(response: Response) -> None:
    """Prevent private dataset responses from being cached."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


def internal_error() -> HTTPException:
    """Return a sanitized internal server error."""

    logger.exception("Dataset operation failed.")

    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Dataset operation could not be completed."
    )


def dataset_not_found() -> HTTPException:
    """Return a consistent dataset lookup error."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Dataset not found."
    )


# Upload dataset

@router.post(
    "",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        400: {"model": ErrorResponse},
        413: {"model": ErrorResponse}
    }
)
def upload_dataset(
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: DatasetSettings,
    response: Response,
    file: Annotated[UploadFile, File()]
) -> DatasetResponse:

    try:

        result = dataset_service.create_dataset(
            db=db,
            user_id=current_user.id,
            source=file.file,
            original_filename=file.filename,
            settings=settings
        )

    except DatasetTooLargeError as exc:

        raise HTTPException(
            status_code=413,
            detail=str(exc)
        ) from None

    except (CSVValidationError, DatasetStorageError) as exc:

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        ) from None

    except (SQLAlchemyError, OSError):

        raise internal_error() from None

    prevent_caching(response)

    return result


# List owned datasets

@router.get(
    "",
    response_model=DatasetListResponse,
    status_code=status.HTTP_200_OK
)
def list_datasets(
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
    limit: Annotated[
        int,
        Query(ge=1, le=100)
    ] = 20,
    offset: Annotated[
        int,
        Query(ge=0, le=2_147_483_647)
    ] = 0
) -> DatasetListResponse:

    try:

        result = dataset_service.list_datasets(
            db=db,
            user_id=current_user.id,
            limit=limit,
            offset=offset
        )

    except SQLAlchemyError:

        raise internal_error() from None

    prevent_caching(response)

    return result


# Retrieve dataset metadata

@router.get(
    "/{dataset_id}",
    response_model=DatasetResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse}
    }
)
def get_dataset(
    dataset_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response
) -> DatasetResponse:

    try:

        result = dataset_service.get_dataset(
            db=db,
            user_id=current_user.id,
            dataset_id=dataset_id
        )

    except DatasetNotFoundError:

        raise dataset_not_found() from None

    except SQLAlchemyError:

        raise internal_error() from None

    prevent_caching(response)

    return result


# Preview dataset rows

@router.get(
    "/{dataset_id}/preview",
    response_model=DatasetPreviewResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
        503: {"model": ErrorResponse}
    }
)
def preview_dataset(
    dataset_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: DatasetSettings,
    response: Response,
    rows: Annotated[
        int | None,
        Query(ge=1, le=1000)
    ] = None
) -> DatasetPreviewResponse:

    if rows is not None and rows > settings.max_preview_rows:

        raise HTTPException(
            status_code=422,
            detail=(
                "Preview rows cannot exceed "
                f"{settings.max_preview_rows}."
            )
        )

    try:

        result = dataset_service.preview_dataset(
            db=db,
            user_id=current_user.id,
            dataset_id=dataset_id,
            settings=settings,
            rows=rows
        )

    except DatasetNotFoundError:

        raise dataset_not_found() from None

    except (
        DatasetFileUnavailableError,
        DatasetStorageError
    ):

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Dataset file is unavailable."
        ) from None

    except (SQLAlchemyError, OSError):

        raise internal_error() from None

    prevent_caching(response)

    return result



# Delete owned dataset

@router.delete(
    "/{dataset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
def delete_dataset(
    dataset_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: DatasetSettings,
) -> Response:

    try:
        dataset_service.delete_dataset(
            db=db,
            user_id=current_user.id,
            dataset_id=dataset_id,
            settings=settings,
        )

    except DatasetNotFoundError:
        raise dataset_not_found() from None

    except DatasetInUseError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from None

    except (SQLAlchemyError, OSError):
        raise internal_error() from None

    response = Response(
        status_code=status.HTTP_204_NO_CONTENT
    )

    prevent_caching(response)

    return response
