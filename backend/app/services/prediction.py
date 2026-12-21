
from dataclasses import dataclass
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.config import Settings

from app.models.registered_model import RegisteredModel
from app.models.training_run import TrainingRun

from app.ml_engine.model_registry import get_model_metadata

from app.ml_engine.predictor import (
    InferenceResult,
    IncompatibleModelError,
    PredictionExecutionError,
    build_prediction_dataframe,
    predict_classification_batch,
)

from app.schemas.prediction import (
    FeatureRecord,
    ModelInputFeatureResponse,
    ModelInputSchemaResponse,
    PredictionResponse,
    BatchPredictionResponse,
)

from app.services.registered_model import (
    get_owned_registered_model,
    build_model_detail,
    InvalidModelRegistrationError,
)

from app.utils.model_storage import (
    ModelStorageError,
    load_model_artifact,
)


# ============================================================
# Prediction service exceptions
# ============================================================


class PredictionServiceError(RuntimeError):
    """Base exception for prediction service failures."""


class InvalidPredictionMetadataError(PredictionServiceError):
    """Raised when registered model metadata is inconsistent."""


class PredictionArtifactUnavailableError(PredictionServiceError):
    """Raised when a stored model cannot be restored."""


class RegisteredModelInferenceError(PredictionServiceError):
    """Raised when registered model inference fails."""


# ============================================================
# Internal serving context
# ============================================================


@dataclass(frozen=True)
class ModelServingContext:
    """Validated metadata required for model inference."""

    input_schema: ModelInputSchemaResponse

    artifact_filename: str

    artifact_size_bytes: int

    artifact_checksum: str


# ============================================================
# Model input schema construction
# ============================================================


def build_model_input_schema(
    model: RegisteredModel,
    run: TrainingRun,
) -> ModelInputSchemaResponse:
    """Construct validated input requirements from training metadata."""

    try:

        detail = build_model_detail(
            model=model,
            run=run,
        )

        metadata = detail.training_metadata

        feature_schema = metadata.feature_schema

        feature_types = {
            **{
                name: "numerical"
                for name in feature_schema.numerical_columns
            },
            **{
                name: "categorical"
                for name in feature_schema.categorical_columns
            },
            **{
                name: "boolean"
                for name in feature_schema.boolean_columns
            },
        }

        features = [
            ModelInputFeatureResponse(
                name=name,
                feature_type=feature_types[name],
                required=True,
                nullable=True,
            )
            for name in feature_schema.feature_columns
        ]

        model_metadata = get_model_metadata(
            detail.model_name
        )

        return ModelInputSchemaResponse(
            model_id=detail.id,
            model_name=detail.model_name,
            version=detail.version,
            feature_schema=feature_schema,
            features=features,
            target_column=metadata.target_column,
            excluded_columns=metadata.excluded_columns,
            class_labels=detail.class_labels,
            supports_probabilities=(
                model_metadata.supports_predict_proba
            ),
        )

    except (
        ValidationError,
        InvalidModelRegistrationError,
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
    ):

        raise InvalidPredictionMetadataError(
            "The registered model contains "
            "invalid prediction metadata."
        ) from None

# ============================================================
# Owned model serving context
# ============================================================


def get_model_serving_context(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> ModelServingContext:
    """Retrieve validated serving metadata for an owned model."""

    model, run = get_owned_registered_model(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    if model.serialization_format != "joblib":

        raise InvalidPredictionMetadataError(
            "The registered model uses an "
            "unsupported serialization format."
        )

    input_schema = build_model_input_schema(
        model=model,
        run=run,
    )

    return ModelServingContext(
        input_schema=input_schema,
        artifact_filename=model.artifact_filename,
        artifact_size_bytes=model.artifact_size_bytes,
        artifact_checksum=model.artifact_checksum,
    )


# ============================================================
# Model schema discovery
# ============================================================


def get_model_input_schema(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> ModelInputSchemaResponse:
    """Return input requirements for an owned registered model."""

    model, run = get_owned_registered_model(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    return build_model_input_schema(
        model=model,
        run=run,
    )


# ============================================================
# Secure registered model inference
# ============================================================


def execute_registered_model_inference(
    db: Session,
    user_id: UUID,
    model_id: UUID,
    records: list[FeatureRecord],
    settings: Settings,
) -> tuple[ModelInputSchemaResponse, InferenceResult]:
    """Load an owned model and execute validated inference.

    This operation requires a dedicated request-scoped session
    without pending database writes.
    """

    # Do not silently discard pending application changes.

    if db.new or db.dirty or db.deleted:

        raise PredictionServiceError(
            "Prediction requires a read-only database session."
        )

    # Retrieve metadata and release the database transaction
    # before performing expensive inference operations.

    try:

        context = get_model_serving_context(
            db=db,
            user_id=user_id,
            model_id=model_id,
        )

    finally:

        db.rollback()

    # Validate inputs before loading the model artifact.

    build_prediction_dataframe(
        records=records,
        input_schema=context.input_schema,
    )

    # Restore only a verified, application-generated artifact.

    try:

        pipeline = load_model_artifact(
            artifact_filename=context.artifact_filename,
            artifact_size_bytes=context.artifact_size_bytes,
            artifact_checksum=context.artifact_checksum,
            settings=settings,
        )

    except (ModelStorageError, OSError):

        raise PredictionArtifactUnavailableError(
            "The registered model artifact is unavailable."
        ) from None

    # Execute inference without retraining or modifying the model.

    try:

        result = predict_classification_batch(
            pipeline=pipeline,
            records=records,
            input_schema=context.input_schema,
        )

    except IncompatibleModelError:

        raise PredictionArtifactUnavailableError(
            "The registered model artifact is incompatible."
        ) from None

    except PredictionExecutionError:

        raise RegisteredModelInferenceError(
            "The registered model could not complete prediction."
        ) from None

    return context.input_schema, result



# ============================================================
# Single registered model prediction
# ============================================================


def predict_registered_model(
    db: Session,
    user_id: UUID,
    model_id: UUID,
    record: FeatureRecord,
    settings: Settings,
) -> PredictionResponse:
    """Execute a single prediction using an owned registered model."""

    schema, inference = execute_registered_model_inference(
        db=db,
        user_id=user_id,
        model_id=model_id,
        records=[record],
        settings=settings,
    )

    if inference.prediction_count != 1:

        raise RegisteredModelInferenceError(
            "The model returned an unexpected "
            "number of predictions."
        )

    try:

        return PredictionResponse(
            model_id=schema.model_id,
            model_name=schema.model_name,
            version=schema.version,
            class_labels=schema.class_labels,
            prediction_duration_seconds=(
                inference.prediction_duration_seconds
            ),
            result=inference.predictions[0],
        )

    except ValidationError:

        raise RegisteredModelInferenceError(
            "The model returned an invalid prediction response."
        ) from None



# ============================================================
# Batch registered model prediction
# ============================================================


def predict_registered_model_batch(
    db: Session,
    user_id: UUID,
    model_id: UUID,
    records: list[FeatureRecord],
    settings: Settings,
) -> BatchPredictionResponse:
    """Execute ordered batch inference using an owned model."""

    schema, inference = execute_registered_model_inference(
        db=db,
        user_id=user_id,
        model_id=model_id,
        records=records,
        settings=settings,
    )

    if inference.prediction_count != len(records):

        raise RegisteredModelInferenceError(
            "The model returned an unexpected "
            "number of predictions."
        )

    try:

        return BatchPredictionResponse(
            model_id=schema.model_id,
            model_name=schema.model_name,
            version=schema.version,
            class_labels=schema.class_labels,
            prediction_duration_seconds=(
                inference.prediction_duration_seconds
            ),
            predictions=list(inference.predictions),
            prediction_count=inference.prediction_count,
        )

    except ValidationError:

        raise RegisteredModelInferenceError(
            "The model returned an invalid batch prediction response."
        ) from None
