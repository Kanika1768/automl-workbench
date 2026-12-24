
"""Service layer for registered ML model management."""

import logging
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.dataset import Dataset
from app.models.experiment import Experiment
from app.models.registered_model import RegisteredModel
from app.models.training_run import TrainingRun

from app.schemas.registered_model import (
    RegisteredModelSummaryResponse,
    RegisteredModelResponse,
    RegisteredModelListResponse,
)

from app.schemas.training import ExperimentConfig

from app.services.experiment import (
    ExperimentNotFoundError,
    get_owned_experiment,
)

from sklearn.pipeline import Pipeline

from app.config import Settings

from app.ml_engine.evaluator import normalize_class_label
from app.ml_engine.model_registry import build_estimator

from app.utils.model_storage import (
    StoredModelArtifact,
    validate_fitted_pipeline,
    save_model_artifact,
    verify_model_artifact,
    delete_model_artifact,
    ModelStorageError,
    open_verified_model_artifact,
)
from contextlib import contextmanager
from dataclasses import dataclass
from typing import BinaryIO, Iterator


logger = logging.getLogger(__name__)


MAX_MODEL_VERSION = 2_147_483_647


# ============================================================
# Model registry exceptions
# ============================================================


class RegisteredModelNotFoundError(LookupError):
    """Raised when an owned registered model cannot be found."""


class ModelRegistrationConflictError(RuntimeError):
    """Raised when a training run already has a registered model."""


class InvalidModelRegistrationError(ValueError):
    """Raised when model registration data is inconsistent."""


class ModelVersionLimitError(RuntimeError):
    """Raised when an experiment exhausts its model versions."""


class ModelRegistryPersistenceError(RuntimeError):
    """Raised when model registry persistence cannot be confirmed."""


class RegisteredModelArtifactUnavailableError(RuntimeError):
    """Raised when a registered model artifact is unavailable."""


# ============================================================
# Registered model ownership
# ============================================================


def get_owned_registered_model(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> tuple[RegisteredModel, TrainingRun]:
    """Retrieve a registered model belonging to the current user."""

    statement = (
        select(
            RegisteredModel,
            TrainingRun,
        )
        .join(
            TrainingRun,
            (
                RegisteredModel.training_run_id
                == TrainingRun.id
            )
            & (
                RegisteredModel.experiment_id
                == TrainingRun.experiment_id
            ),
        )
        .join(
            Experiment,
            TrainingRun.experiment_id == Experiment.id,
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(
            RegisteredModel.id == model_id,
            Dataset.user_id == user_id,
        )
        .execution_options(
            populate_existing=True
        )
    )

    row = db.execute(statement).one_or_none()

    if row is None:
        raise RegisteredModelNotFoundError(
            "Registered model not found."
        )

    return row[0], row[1]


# ============================================================
# Persistent model version allocation
# ============================================================


def allocate_model_version(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
) -> int:
    """Allocate the next version within the caller's transaction."""

    experiment = get_owned_experiment(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
        lock=True,
    )

    current_version = experiment.last_model_version

    if current_version >= MAX_MODEL_VERSION:
        raise ModelVersionLimitError(
            "The experiment has reached its "
            "maximum model version."
        )

    next_version = current_version + 1

    experiment.last_model_version = next_version

    # Persist the counter within the current transaction.
    # The caller controls the final commit or rollback.

    db.flush()

    return next_version


# ============================================================
# Registered model consistency validation
# ============================================================


def validate_registered_model_run(
    model: RegisteredModel,
    run: TrainingRun,
) -> None:
    """Validate the relationship between a model and its run."""

    if model.training_run_id != run.id:
        raise InvalidModelRegistrationError(
            "Registered model training run mismatch."
        )

    if model.experiment_id != run.experiment_id:
        raise InvalidModelRegistrationError(
            "Registered model experiment mismatch."
        )

    if run.status != "succeeded":
        raise InvalidModelRegistrationError(
            "Registered models require a successful "
            "training run."
        )

    if (
        run.best_model_name is None
        or run.best_cv_score is None
        or run.selection_result is None
        or run.evaluation_result is None
        or run.training_metadata is None
    ):
        raise InvalidModelRegistrationError(
            "Registered model training metadata "
            "is incomplete."
        )


# ============================================================
# Registered model summary construction
# ============================================================


def build_model_summary(
    model: RegisteredModel,
    run: TrainingRun,
) -> RegisteredModelSummaryResponse:
    """Construct a validated public model summary."""

    validate_registered_model_run(
        model=model,
        run=run,
    )

    configuration = ExperimentConfig.model_validate(
        run.configuration_snapshot
    )

    return RegisteredModelSummaryResponse(
        id=model.id,
        training_run_id=model.training_run_id,
        experiment_id=model.experiment_id,
        model_name=run.best_model_name,
        version=model.version,
        best_cv_score=run.best_cv_score,
        selection_metric=(
            configuration.training.selection_metric
        ),
        artifact_size_bytes=model.artifact_size_bytes,
        serialization_format=model.serialization_format,
        class_labels=model.class_labels,
        created_at=model.created_at,
    )


# ============================================================
# Registered model detail construction
# ============================================================


def build_model_detail(
    model: RegisteredModel,
    run: TrainingRun,
) -> RegisteredModelResponse:
    """Construct complete validated model metadata."""

    summary = build_model_summary(
        model=model,
        run=run,
    )

    return RegisteredModelResponse(
        **summary.model_dump(),
        artifact_checksum=model.artifact_checksum,
        dataset_checksum=run.dataset_checksum,
        configuration_snapshot=run.configuration_snapshot,
        environment_metadata=run.environment_metadata,
        evaluation_result=run.evaluation_result,
        training_metadata=run.training_metadata,
    )


# ============================================================
# Model artifact cleanup
# ============================================================


def cleanup_model_artifact(
    artifact_filename: str,
    settings: Settings,
) -> None:
    """Attempt compensating cleanup without masking failures."""

    try:
        delete_model_artifact(
            artifact_filename=artifact_filename,
            settings=settings,
        )

    except Exception as exc:
        logger.warning(
            "Model artifact cleanup failed (%s).",
            type(exc).__name__,
        )


# ============================================================
# Model artifact preparation
# ============================================================


def prepare_model_artifact(
    pipeline: Pipeline,
    settings: Settings,
) -> StoredModelArtifact:
    """Serialize and verify a fitted classification pipeline."""

    artifact = save_model_artifact(
        pipeline=pipeline,
        settings=settings,
    )

    try:
        verify_model_artifact(
            artifact_filename=artifact.artifact_filename,
            artifact_size_bytes=artifact.artifact_size_bytes,
            artifact_checksum=artifact.artifact_checksum,
            settings=settings,
        )

    except BaseException:
        cleanup_model_artifact(
            artifact_filename=artifact.artifact_filename,
            settings=settings,
        )

        raise

    return artifact


# ============================================================
# Fitted pipeline class labels
# ============================================================


def extract_model_class_labels(
    pipeline: Pipeline,
) -> list[str | int | float | bool]:
    """Extract JSON-compatible labels from a fitted pipeline."""

    validate_fitted_pipeline(pipeline)

    labels = [
        normalize_class_label(label)
        for label in pipeline.classes_
    ]

    if not 2 <= len(labels) <= 100:
        raise InvalidModelRegistrationError(
            "Registered models must contain "
            "between 2 and 100 classes."
        )

    if len(set(labels)) != len(labels):
        raise InvalidModelRegistrationError(
            "Registered model class labels "
            "must be unique."
        )

    return labels


# ============================================================
# Automatic model registration
# ============================================================


def validate_registered_estimator(
    run: TrainingRun,
    pipeline: Pipeline,
) -> None:
    """Verify that the fitted estimator matches the recorded configuration."""

    configuration = ExperimentConfig.model_validate(
        run.configuration_snapshot
    )

    model_name = run.best_model_name

    if model_name not in configuration.training.selected_models:
        raise InvalidModelRegistrationError(
            "The winning model is not in the configuration snapshot."
        )

    actual_hyperparameters = run.training_metadata.get(
        "best_model_hyperparameters"
    )

    if not isinstance(actual_hyperparameters, dict):
        raise InvalidModelRegistrationError(
            "Winning model hyperparameters are unavailable."
        )

    training_payload = configuration.training.model_dump()

    training_payload["hyperparameters"][model_name] = (
        actual_hyperparameters
    )

    expected_config = type(
        configuration.training
    ).model_validate(training_payload)

    expected_estimator = build_estimator(
        model_name=model_name,
        config=expected_config,
    )

    actual_estimator = pipeline.named_steps.get("model")

    if type(actual_estimator) is not type(expected_estimator):
        raise InvalidModelRegistrationError(
            "Fitted estimator type does not match "
            "the winning model."
        )

    if (
        actual_estimator.get_params(deep=False)
        != expected_estimator.get_params(deep=False)
    ):
        raise InvalidModelRegistrationError(
            "Fitted estimator parameters do not match "
            "the winning configuration."
        )


def register_trained_model(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    run: TrainingRun,
    pipeline: Pipeline,
    artifact: StoredModelArtifact,
) -> RegisteredModel:
    """Register a trained pipeline within the caller's transaction.

    The caller must finalize the successful training run and
    commit both operations in the same database transaction.
    """

    # Acquire the experiment lock before registration.

    get_owned_experiment(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
        lock=True,
    )

    if run.experiment_id != experiment_id:
        raise InvalidModelRegistrationError(
            "Training run does not belong "
            "to the selected experiment."
        )

    # The caller must have finalized and flushed the run
    # within the current transaction.

    persisted_run = db.scalar(
        select(TrainingRun)
        .where(
            TrainingRun.id == run.id,
            TrainingRun.experiment_id == experiment_id,
        )
        .with_for_update(of=TrainingRun)
        .execution_options(populate_existing=True)
    )

    if persisted_run is None:
        raise InvalidModelRegistrationError(
            "Training run could not be found."
        )

    if persisted_run.status != "succeeded":
        raise InvalidModelRegistrationError(
            "Only successful training runs "
            "can register models."
        )

    if (
        persisted_run.best_model_name is None
        or persisted_run.best_cv_score is None
        or persisted_run.selection_result is None
        or persisted_run.evaluation_result is None
        or persisted_run.training_metadata is None
    ):
        raise InvalidModelRegistrationError(
            "Training run metadata is incomplete."
        )

    # Prevent duplicate registration of the same run.

    existing_model_id = db.scalar(
        select(RegisteredModel.id)
        .where(
            RegisteredModel.training_run_id
            == persisted_run.id
        )
    )

    if existing_model_id is not None:
        raise ModelRegistrationConflictError(
            "This training run already has "
            "a registered model."
        )

    # Verify the actual estimator against the winning configuration.

    validate_registered_estimator(
        run=persisted_run,
        pipeline=pipeline,
    )

    # Extract labels from the actual fitted classifier.

    class_labels = extract_model_class_labels(
        pipeline
    )

    evaluation_labels = (
        persisted_run.evaluation_result
        .get("confusion_matrix", {})
        .get("labels")
    )

    if class_labels != evaluation_labels:
        raise InvalidModelRegistrationError(
            "Fitted model class labels do not "
            "match the evaluation results."
        )

    if artifact.serialization_format != "joblib":
        raise InvalidModelRegistrationError(
            "Unsupported model serialization format."
        )

    # Allocate a persistent version under the experiment lock.

    version = allocate_model_version(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
    )

    registered_model = RegisteredModel(
        training_run_id=persisted_run.id,
        experiment_id=experiment_id,
        version=version,
        artifact_filename=artifact.artifact_filename,
        artifact_size_bytes=artifact.artifact_size_bytes,
        artifact_checksum=artifact.artifact_checksum,
        class_labels=class_labels,
        serialization_format=artifact.serialization_format,
    )

    db.add(registered_model)

    db.flush()

    db.refresh(registered_model)

    # Validate complete public metadata before allowing
    # the caller to commit the transaction.

    build_model_detail(
        model=registered_model,
        run=persisted_run,
    )

    return registered_model


# ============================================================
# Registered model retrieval
# ============================================================


def get_registered_model(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> RegisteredModelResponse:
    """Retrieve complete metadata for an owned registered model."""

    model, run = get_owned_registered_model(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    return build_model_detail(
        model=model,
        run=run,
    )


# ============================================================
# Registered model listing
# ============================================================


def list_registered_models(
    db: Session,
    user_id: UUID,
    *,
    experiment_id: UUID | None = None,
    limit: int = 20,
    offset: int = 0,
) -> RegisteredModelListResponse:
    """List registered models belonging to the current user."""

    # Validate pagination parameters.

    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError(
            "Limit must be an integer between 1 and 100."
        )

    if (
        type(offset) is not int
        or not 0 <= offset <= 2_147_483_647
    ):
        raise ValueError(
            "Offset must be a nonnegative integer "
            "within the supported range."
        )

    # Verify ownership of an explicitly selected experiment.

    if experiment_id is not None:
        try:
            get_owned_experiment(
                db=db,
                user_id=user_id,
                experiment_id=experiment_id,
            )

        except ExperimentNotFoundError:
            raise RegisteredModelNotFoundError(
                "Experiment not found."
            ) from None

    # Construct the ownership-aware base query.

    statement = (
        select(
            RegisteredModel,
            TrainingRun,
        )
        .join(
            TrainingRun,
            (
                RegisteredModel.training_run_id
                == TrainingRun.id
            )
            & (
                RegisteredModel.experiment_id
                == TrainingRun.experiment_id
            ),
        )
        .join(
            Experiment,
            TrainingRun.experiment_id == Experiment.id,
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(
            Dataset.user_id == user_id,
        )
        .execution_options(
            populate_existing=True
        )
    )

    # Apply the optional experiment filter.

    if experiment_id is not None:
        statement = statement.where(
            RegisteredModel.experiment_id
            == experiment_id
        )

    # Calculate the total number of matching models
    # using a window function.

    paginated_statement = (
        statement
        .add_columns(
            func.count().over().label("total_count")
        )
        .order_by(
            RegisteredModel.created_at.desc(),
            RegisteredModel.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )

    rows = db.execute(
        paginated_statement
    ).all()

    # Construct public model summaries.

    models = [
        build_model_summary(
            model=row[0],
            run=row[1],
        )
        for row in rows
    ]

    if rows:
        total = int(rows[0][2])

    else:
        # An empty page may still have matching records
        # when the requested offset exceeds the total.

        count_statement = (
            select(func.count())
            .select_from(
                statement
                .with_only_columns(RegisteredModel.id)
                .subquery()
            )
        )

        total = int(
            db.scalar(count_statement) or 0
        )

    return RegisteredModelListResponse(
        models=models,
        total=total,
        limit=limit,
        offset=offset,
    )


# ============================================================
# Registered model deletion locking
# ============================================================


def get_registered_model_for_deletion(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> RegisteredModel:
    """Retrieve and lock an owned model for deletion."""

    model, _ = get_owned_registered_model(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    experiment_id = model.experiment_id

    # Maintain the same lock order used during registration.

    try:
        get_owned_experiment(
            db=db,
            user_id=user_id,
            experiment_id=experiment_id,
            lock=True,
        )

    except ExperimentNotFoundError:
        raise RegisteredModelNotFoundError(
            "Registered model not found."
        ) from None

    # Re-query after acquiring the experiment lock.
    # Another transaction may have deleted the model.

    statement = (
        select(RegisteredModel)
        .where(
            RegisteredModel.id == model_id,
            RegisteredModel.experiment_id == experiment_id,
        )
        .with_for_update(of=RegisteredModel)
        .execution_options(
            populate_existing=True
        )
    )

    locked_model = db.scalar(statement)

    if locked_model is None:
        raise RegisteredModelNotFoundError(
            "Registered model not found."
        )

    return locked_model


# ============================================================
# Registered model deletion
# ============================================================


def delete_registered_model(
    db: Session,
    user_id: UUID,
    model_id: UUID,
    settings: Settings,
) -> None:
    """Delete registered metadata and clean up its artifact."""

    try:
        model = get_registered_model_for_deletion(
            db=db,
            user_id=user_id,
            model_id=model_id,
        )

        # Preserve the filename before deleting the ORM object.

        artifact_filename = model.artifact_filename

        # Delete only the registry entry.
        # Preserve the training run and version counter.

        db.delete(model)

        db.flush()

    except Exception:
        db.rollback()
        raise

    # Commit metadata deletion before removing the file.

    try:
        db.commit()

    except Exception as exc:
        db.rollback()

        logger.warning(
            "Registered model deletion commit failed (%s).",
            type(exc).__name__,
        )

        raise ModelRegistryPersistenceError(
            "Model deletion could not be confirmed."
        ) from None

    # Only remove the artifact after a confirmed commit.

    cleanup_model_artifact(
        artifact_filename=artifact_filename,
        settings=settings,
    )

# ============================================================
# Verified model artifact downloads
# ============================================================


MODEL_DOWNLOAD_CHUNK_SIZE = 1024 * 1024


@dataclass(frozen=True)
class ModelDownloadMetadata:
    """Metadata required for a verified model download."""

    model_id: UUID
    artifact_filename: str
    artifact_size_bytes: int
    artifact_checksum: str
    download_filename: str


def get_model_download_metadata(
    db: Session,
    user_id: UUID,
    model_id: UUID,
) -> ModelDownloadMetadata:
    """Retrieve download metadata for an owned model."""

    model, run = get_owned_registered_model(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    summary = build_model_summary(
        model=model,
        run=run,
    )

    download_filename = (
        f"{summary.model_name}"
        f"_v{summary.version}"
        f"_{summary.id.hex}.joblib"
    )

    return ModelDownloadMetadata(
        model_id=model.id,
        artifact_filename=model.artifact_filename,
        artifact_size_bytes=model.artifact_size_bytes,
        artifact_checksum=model.artifact_checksum,
        download_filename=download_filename,
    )

@contextmanager
def open_registered_model_download(
    metadata: ModelDownloadMetadata,
    settings: Settings,
) -> Iterator[BinaryIO]:
    """Open a registered artifact after integrity verification."""

    try:
        with open_verified_model_artifact(
            artifact_filename=metadata.artifact_filename,
            artifact_size_bytes=metadata.artifact_size_bytes,
            artifact_checksum=metadata.artifact_checksum,
            settings=settings,
        ) as source:

            yield source

    except (ModelStorageError, OSError) as exc:
        logger.warning(
            "Registered model download failed for model %s (%s).",
            metadata.model_id,
            type(exc).__name__,
        )

        raise RegisteredModelArtifactUnavailableError(
            "Registered model artifact is unavailable."
        ) from None

def iter_model_download_chunks(
    source: BinaryIO,
) -> Iterator[bytes]:
    """Read a verified artifact in bounded binary chunks."""

    while True:
        chunk = source.read(
            MODEL_DOWNLOAD_CHUNK_SIZE
        )

        if not chunk:
            break

        yield chunk
