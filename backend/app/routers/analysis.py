import logging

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

from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings, get_settings

from app.dependencies import (
    CurrentUser,
    DatabaseSession,
)

from app.schemas.common import ErrorResponse

from app.schemas.analysis import (
    DatasetAnalysisResponse,
    TargetAnalysisResponse,
)

from app.services.analysis import (
    get_dataset_analysis,
    get_target_analysis,
    InvalidAnalysisParameterError,
    InvalidTargetColumnError,
)

from app.services.dataset import (
    DatasetNotFoundError,
    DatasetFileUnavailableError,
)

logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/datasets",
    tags=["Analysis"],
    responses={
        400: {"model": ErrorResponse},
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)


AnalysisSettings = Annotated[
    Settings,
    Depends(get_settings),
]


def prevent_caching(response: Response) -> None:
    """Prevent caching of private dataset analysis responses."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


def dataset_not_found() -> HTTPException:
    """Return a generic dataset-not-found response."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Dataset not found.",
    )


def dataset_file_unavailable() -> HTTPException:
    """Return a generic dataset availability error."""

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Dataset file is unavailable.",
    )


def internal_error() -> HTTPException:
    """Log an internal failure without exposing details to clients."""

    logger.exception("Dataset analysis operation failed.")

    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Dataset analysis could not be completed.",
    )


@router.get(
    "/{dataset_id}/analysis",
    response_model=DatasetAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate exploratory data analysis",
)
def analyze_dataset_endpoint(
    dataset_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: AnalysisSettings,
    response: Response,
    bins: Annotated[
        int,
        Query(
            ge=1,
            le=50,
            description="Number of histogram bins.",
        ),
    ] = 10,
    top_n: Annotated[
        int,
        Query(
            ge=1,
            le=50,
            description="Maximum displayed categories per column.",
        ),
    ] = 10,
) -> DatasetAnalysisResponse:
    """Generate a complete EDA report for an owned dataset."""

    try:
        result = get_dataset_analysis(
            db=db,
            user_id=current_user.id,
            dataset_id=dataset_id,
            settings=settings,
            bins=bins,
            top_n=top_n,
        )

    except DatasetNotFoundError as exc:
        raise dataset_not_found() from exc

    except DatasetFileUnavailableError as exc:
        raise dataset_file_unavailable() from exc

    except InvalidAnalysisParameterError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except (SQLAlchemyError, OSError) as exc:
        raise internal_error() from exc

    prevent_caching(response)

    return result


@router.get(
    "/{dataset_id}/analysis/target",
    response_model=TargetAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze a classification target",
)
def analyze_target_endpoint(
    dataset_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: AnalysisSettings,
    response: Response,
    target_column: Annotated[
        str,
        Query(
            min_length=1,
            description="Name of the selected target column.",
        ),
    ],
) -> TargetAnalysisResponse:
    """Analyze the suitability of a selected classification target."""

    try:
        result = get_target_analysis(
            db=db,
            user_id=current_user.id,
            dataset_id=dataset_id,
            settings=settings,
            target_column=target_column,
        )

    except DatasetNotFoundError as exc:
        raise dataset_not_found() from exc

    except DatasetFileUnavailableError as exc:
        raise dataset_file_unavailable() from exc

    except InvalidTargetColumnError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except (SQLAlchemyError, OSError) as exc:
        raise internal_error() from exc

    prevent_caching(response)

    return result
