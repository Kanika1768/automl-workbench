
"""Authenticated model prediction endpoints."""

import logging

from contextlib import contextmanager
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Response,
    status,
)

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings, get_settings

from app.dependencies import (
    CurrentUser,
    DatabaseSession,
)

from app.schemas.common import ErrorResponse

from app.schemas.prediction import (
    ModelInputSchemaResponse,
    PredictionRequest,
    PredictionResponse,
    BatchPredictionRequest,
    BatchPredictionResponse,
)

from app.ml_engine.predictor import (
    InvalidPredictionInputError,
)

from app.services import prediction as prediction_service

from app.services.prediction import (
    PredictionServiceError,
    InvalidPredictionMetadataError,
    PredictionArtifactUnavailableError,
    RegisteredModelInferenceError,
)

from app.services.registered_model import (
    RegisteredModelNotFoundError,
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/models",
    tags=["Model Serving"],
    responses={
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)


PredictionSettings = Annotated[
    Settings,
    Depends(get_settings),
]

# ============================================================
# Response and exception helpers
# ============================================================


def prevent_caching(response: Response) -> None:
    """Prevent caching of private prediction responses."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


@contextmanager
def handle_prediction_errors():
    """Translate prediction failures into sanitized HTTP errors."""

    headers = {
        "Cache-Control": "no-store",
        "Pragma": "no-cache",
    }

    try:

        yield

    except RegisteredModelNotFoundError:

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registered model not found.",
            headers=headers,
        ) from None

    except InvalidPredictionInputError:

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Prediction input does not match "
                "the model input schema."
            ),
            headers=headers,
        ) from None

    except PredictionArtifactUnavailableError:

        logger.warning(
            "Registered model artifact is unavailable."
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Registered model artifact is unavailable.",
            headers=headers,
        ) from None

    except SQLAlchemyError:

        logger.error(
            "Prediction database operation failed."
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Prediction database operation is unavailable.",
            headers=headers,
        ) from None

    except (
        InvalidPredictionMetadataError,
        RegisteredModelInferenceError,
        PredictionServiceError,
        ValidationError,
    ):

        logger.error(
            "Registered model prediction operation failed."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Prediction operation could not be completed.",
            headers=headers,
        ) from None

# ============================================================
# Model input schema discovery
# ============================================================


@router.get(
    "/{model_id}/schema",
    response_model=ModelInputSchemaResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve model input requirements",
)
def get_model_input_schema(
    model_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> ModelInputSchemaResponse:
    """Return the original input features of an owned model."""

    with handle_prediction_errors():

        result = prediction_service.get_model_input_schema(
            db=db,
            user_id=current_user.id,
            model_id=model_id,
        )

    prevent_caching(response)

    return result

# ============================================================
# Single model prediction
# ============================================================


@router.post(
    "/{model_id}/predict",
    response_model=PredictionResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse},
    },
    summary="Generate a single model prediction",
)
def predict_model(
    model_id: UUID,
    request: PredictionRequest,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: PredictionSettings,
    response: Response,
) -> PredictionResponse:
    """Generate a prediction using an owned fitted model."""

    with handle_prediction_errors():

        result = prediction_service.predict_registered_model(
            db=db,
            user_id=current_user.id,
            model_id=model_id,
            record=request.features,
            settings=settings,
        )

    prevent_caching(response)

    return result

# ============================================================
# Batch model prediction
# ============================================================


@router.post(
    "/{model_id}/predict/batch",
    response_model=BatchPredictionResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse},
    },
    summary="Generate batch model predictions",
)
def predict_model_batch(
    model_id: UUID,
    request: BatchPredictionRequest,
    db: DatabaseSession,
    current_user: CurrentUser,
    settings: PredictionSettings,
    response: Response,
) -> BatchPredictionResponse:
    """Generate ordered predictions for multiple input records."""

    with handle_prediction_errors():

        result = (
            prediction_service.predict_registered_model_batch(
                db=db,
                user_id=current_user.id,
                model_id=model_id,
                records=request.records,
                settings=settings,
            )
        )

    prevent_caching(response)

    return result
