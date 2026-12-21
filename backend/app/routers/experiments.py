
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

from app.schemas.experiment import (
    ExperimentCreateRequest,
    ExperimentUpdateRequest,
    ExperimentResponse,
    ExperimentListResponse,
)

from app.schemas.training_run import (
    TrainingRunResponse,
    TrainingRunListResponse,
)

from app.services import experiment as experiment_service
from app.services import training_run as training_run_service

from app.services.dataset import DatasetNotFoundError

from app.services.experiment import (
    ExperimentNotFoundError,
    InvalidExperimentConfigurationError,
    ExperimentHasActiveRunError,
    ExperimentHasRegisteredModelsError,
)

from app.services.training_run import (
    TrainingRunNotFoundError,
    TrainingRunConflictError,
    TrainingRunPersistenceError,
    InvalidTrainingRunStateError,
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/experiments",
    tags=["Experiments"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
    },
)


ExperimentSettings = Annotated[
    Settings,
    Depends(get_settings),
]


# ============================================================
# Response and exception helpers
# ============================================================


def prevent_caching(response: Response) -> None:
    """Prevent caching of private experiment responses."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


def dataset_not_found() -> HTTPException:
    """Return a consistent dataset lookup error."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Dataset not found.",
    )


def experiment_not_found() -> HTTPException:
    """Return a consistent experiment lookup error."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Experiment not found.",
    )


def training_run_not_found() -> HTTPException:
    """Return a consistent training run lookup error."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Training run not found.",
    )


def internal_error() -> HTTPException:
    """Return a sanitized internal server error."""

    logger.error("Experiment operation failed.")

    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Experiment operation could not be completed.",
    )


def training_persistence_unavailable() -> HTTPException:
    """Report an unavailable or uncertain persistence outcome."""

    logger.error("Training run persistence failed.")

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=(
            "Training run persistence could not be confirmed. "
            "Check training history before retrying."
        ),
    )

# ============================================================
# Experiment management endpoints
# ============================================================


@router.post(
    "",
    response_model=ExperimentResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
    summary="Create an experiment",
)
def create_experiment(
    request: ExperimentCreateRequest,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> ExperimentResponse:
    """Create an experiment for an owned dataset."""

    try:
        result = experiment_service.create_experiment(
            db=db,
            user_id=current_user.id,
            request=request,
        )

    except DatasetNotFoundError:
        raise dataset_not_found() from None

    except InvalidExperimentConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from None

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "",
    response_model=ExperimentListResponse,
    status_code=status.HTTP_200_OK,
    summary="List owned experiments",
)
def list_experiments(
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
    limit: Annotated[
        int,
        Query(ge=1, le=100),
    ] = 20,
    offset: Annotated[
        int,
        Query(ge=0, le=2_147_483_647),
    ] = 0,
) -> ExperimentListResponse:
    """Return paginated experiments belonging to the user."""

    try:
        result = experiment_service.list_experiments(
            db=db,
            user_id=current_user.id,
            limit=limit,
            offset=offset,
        )

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "/{experiment_id}",
    response_model=ExperimentResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
    },
    summary="Retrieve an experiment",
)
def get_experiment(
    experiment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> ExperimentResponse:
    """Retrieve an owned experiment."""

    try:
        result = experiment_service.get_experiment(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.patch(
    "/{experiment_id}",
    response_model=ExperimentResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
    summary="Update an experiment",
)
def update_experiment(
    experiment_id: UUID,
    request: ExperimentUpdateRequest,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> ExperimentResponse:
    """Update an experiment without modifying run history."""

    try:
        result = experiment_service.update_experiment(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
            request=request,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except DatasetNotFoundError:
        raise dataset_not_found() from None

    except InvalidExperimentConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from None

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.delete(
    "/{experiment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
    summary="Delete an experiment",
)

def delete_experiment(
    experiment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
) -> Response:
    """Delete an experiment without active runs or registered models."""

    try:
        experiment_service.delete_experiment(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except (
        ExperimentHasActiveRunError,
        ExperimentHasRegisteredModelsError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from None

    except SQLAlchemyError:
        raise internal_error() from None

    response = Response(
        status_code=status.HTTP_204_NO_CONTENT,
    )

    prevent_caching(response)

    return response


# ============================================================
# Training execution and history endpoints
# ============================================================


@router.post(
    "/{experiment_id}/runs",
    response_model=TrainingRunResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="Execute automated model training",
)
def execute_training_run(
    experiment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: ExperimentSettings,
    response: Response,
) -> TrainingRunResponse:
    """Execute and persist an automated classification run."""

    try:
        result = training_run_service.execute_training_run(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
            settings=settings,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except DatasetNotFoundError:
        raise dataset_not_found() from None

    except InvalidExperimentConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from None

    except TrainingRunConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from None

    except TrainingRunPersistenceError:
        raise training_persistence_unavailable() from None

    except (
        SQLAlchemyError,
        InvalidTrainingRunStateError,
    ):
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "/{experiment_id}/runs",
    response_model=TrainingRunListResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
    },
    summary="List experiment training runs",
)
def list_training_runs(
    experiment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
    limit: Annotated[
        int,
        Query(ge=1, le=100),
    ] = 20,
    offset: Annotated[
        int,
        Query(ge=0, le=2_147_483_647),
    ] = 0,
) -> TrainingRunListResponse:
    """Retrieve paginated training history."""

    try:
        result = training_run_service.list_training_runs(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
            limit=limit,
            offset=offset,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result

@router.get(
    "/{experiment_id}/runs/{run_id}",
    response_model=TrainingRunResponse,
    status_code=status.HTTP_200_OK,
    responses={
        404: {"model": ErrorResponse},
    },
    summary="Retrieve detailed training results",
)
def get_training_run(
    experiment_id: UUID,
    run_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> TrainingRunResponse:
    """Retrieve complete details of an owned training run."""

    try:
        result = training_run_service.get_training_run(
            db=db,
            user_id=current_user.id,
            experiment_id=experiment_id,
            run_id=run_id,
        )

    except ExperimentNotFoundError:
        raise experiment_not_found() from None

    except TrainingRunNotFoundError:
        raise training_run_not_found() from None

    except SQLAlchemyError:
        raise internal_error() from None

    prevent_caching(response)

    return result
