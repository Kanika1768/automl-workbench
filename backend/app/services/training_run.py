
import logging
import platform

from copy import deepcopy
from dataclasses import asdict, dataclass
from importlib.metadata import version
from uuid import UUID
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings

from app.models.dataset import Dataset
from app.models.training_run import TrainingRun

from app.schemas.training import ExperimentConfig

from app.schemas.training_run import (
    TrainingRunResponse,
    TrainingRunSummaryResponse,
    TrainingRunListResponse,
    ModelSelectionResponse,
    ClassificationEvaluationResponse,
    TrainingMetadataResponse,
)

from app.services.dataset import get_owned_dataset

from app.services.experiment import (
    get_owned_experiment,
    has_active_training_run,
    validate_experiment_configuration,
)
from app.services.registered_model import (
    prepare_model_artifact,
    cleanup_model_artifact,
    register_trained_model,
    InvalidModelRegistrationError,
    ModelRegistrationConflictError,
    ModelVersionLimitError,
)

from app.utils.model_storage import ModelStorageError

from app.utils.dataset_loader import (
    load_dataset_dataframe,
    DatasetLoadError,
)

from app.ml_engine.data_splitter import (
    DataPreparationError,
)

from app.ml_engine.model_selector import (
    ModelSelectionError,
)

from app.ml_engine.trainer import (
    TrainingResult,
    TrainingError,
    NoSuccessfulModelError,
    FinalTrainingError,
    FinalEvaluationError,
    train_classification_model,
)


logger = logging.getLogger(__name__)


# ============================================================
# Training run exceptions
# ============================================================


class TrainingRunNotFoundError(LookupError):
    """Raised when an owned training run cannot be found."""


class TrainingRunConflictError(RuntimeError):
    """Raised when an experiment already has an active run."""


class InvalidTrainingRunStateError(RuntimeError):
    """Raised when an invalid lifecycle transition is attempted."""


class TrainingRunPersistenceError(RuntimeError):
    """Raised when training results cannot be persisted."""

class InvalidTrainingResultError(ValueError):
    """Raised when training results violate persistence requirements."""

class TrainingArtifactError(RuntimeError):
    """Raised when a trained model artifact cannot be registered."""


# ============================================================
# Training execution context
# ============================================================


@dataclass(frozen=True)
class TrainingExecutionContext:
    """Information required to execute training outside a transaction."""

    run_id: UUID

    experiment_id: UUID

    user_id: UUID

    dataset: Dataset

    configuration: ExperimentConfig


# ============================================================
# Reproducibility metadata
# ============================================================


def collect_environment_metadata() -> dict[str, str]:
    """Record the software environment used for training."""

    return {
        "python": platform.python_version(),
        "scikit_learn": version("scikit-learn"),
        "optuna": version("optuna"),
        "pandas": version("pandas"),
        "numpy": version("numpy"),
        "scipy": version("scipy"),
        "joblib": version("joblib"),
        "threadpoolctl": version("threadpoolctl"),
        "platform": platform.system(),
        "architecture": platform.machine(),
    }


def copy_dataset_metadata(dataset: Dataset) -> Dataset:
    """Create an independent dataset metadata object."""

    return Dataset(
        id=dataset.id,
        user_id=dataset.user_id,
        name=dataset.name,
        original_filename=dataset.original_filename,
        storage_filename=dataset.storage_filename,
        file_size_bytes=dataset.file_size_bytes,
        row_count=dataset.row_count,
        column_count=dataset.column_count,
        column_names=deepcopy(dataset.column_names),
        column_types=deepcopy(dataset.column_types),
        sha256_checksum=dataset.sha256_checksum,
        created_at=dataset.created_at,
        updated_at=dataset.updated_at,
    )


# ============================================================
# Training run ownership
# ============================================================


def get_owned_training_run(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    run_id: UUID,
    *,
    lock: bool = False,
) -> TrainingRun:
    """Retrieve a run belonging to an owned experiment."""

    get_owned_experiment(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
        lock=lock,
    )

    statement = (
        select(TrainingRun)
        .where(
            TrainingRun.id == run_id,
            TrainingRun.experiment_id == experiment_id,
        )
        .execution_options(
            populate_existing=True
        )
    )

    if lock:
        statement = statement.with_for_update(
            of=TrainingRun
        )

    run = db.scalar(statement)

    if run is None:
        raise TrainingRunNotFoundError(
            "Training run not found."
        )

    return run


# ============================================================
# Active training run creation
# ============================================================


def create_running_training_run(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
) -> TrainingExecutionContext:
    """Create and commit a running training execution."""

    try:
        experiment = get_owned_experiment(
            db=db,
            user_id=user_id,
            experiment_id=experiment_id,
            lock=True,
        )

        if has_active_training_run(
            db=db,
            experiment_id=experiment.id,
        ):
            raise TrainingRunConflictError(
                "This experiment already has an active training run."
            )

        dataset = get_owned_dataset(
            db=db,
            user_id=user_id,
            dataset_id=experiment.dataset_id,
        )

        configuration = ExperimentConfig.model_validate(
            experiment.configuration
        )

        validate_experiment_configuration(
            dataset=dataset,
            configuration=configuration,
        )

        environment_metadata = (
            collect_environment_metadata()
        )

        dataset_snapshot = copy_dataset_metadata(
            dataset
        )

        timestamp = db.scalar(
            select(func.clock_timestamp())
        )

        run = TrainingRun(
            experiment_id=experiment.id,
            status="running",
            configuration_snapshot=configuration.model_dump(
                mode="json"
            ),
            dataset_checksum=dataset.sha256_checksum,
            environment_metadata=environment_metadata,
            created_at=timestamp,
            started_at=timestamp,
        )

        db.add(run)
        db.flush()
        db.refresh(run)

        # Validate the persisted running-state representation.
        TrainingRunResponse.model_validate(run)

        context = TrainingExecutionContext(
            run_id=run.id,
            experiment_id=experiment.id,
            user_id=user_id,
            dataset=dataset_snapshot,
            configuration=configuration,
        )

        db.commit()

        return context

    except IntegrityError as exc:
        db.rollback()

        sqlstate = getattr(
            exc.orig,
            "sqlstate",
            None,
        )

        diagnostic = getattr(
            exc.orig,
            "diag",
            None,
        )

        constraint_name = getattr(
            diagnostic,
            "constraint_name",
            None,
        )

        if (
            sqlstate == "23505"
            and constraint_name
            == "uq_training_runs_active_experiment"
        ):
            raise TrainingRunConflictError(
                "This experiment already has an active training run."
            ) from exc

        raise

    except Exception:
        db.rollback()
        raise

# ============================================================
# Training result serialization
# ============================================================


def serialize_selection_result(
    selection_result,
) -> dict:
    """Validate and serialize model selection diagnostics."""

    validated = ModelSelectionResponse.model_validate(
        asdict(selection_result)
    )

    return validated.model_dump(
        mode="json",
        exclude_computed_fields=True,
    )


def serialize_training_result(
    result: TrainingResult,
) -> dict:
    """Prepare validated training results for database storage."""

    payload = result.to_dict()

    selection = serialize_selection_result(
        result.selection_result
    )

    evaluation = ClassificationEvaluationResponse.model_validate(
        payload["evaluation_result"]
    )

    metadata = TrainingMetadataResponse.model_validate({
        "best_model_hyperparameters": (
            payload["best_model_hyperparameters"]
        ),
        "feature_schema": payload["feature_schema"],
        "target_column": payload["target_column"],
        "excluded_columns": payload["excluded_columns"],
        "train_size": payload["train_size"],
        "test_size": payload["test_size"],
        "total_size": payload["total_size"],
        "feature_count": payload["feature_count"],
        "class_count": payload["class_count"],
        "durations": payload["durations"],
    })

    return {
        "best_model_name": result.best_model_name,
        "best_cv_score": result.best_cv_score,
        "selection_result": selection,
        "evaluation_result": evaluation.model_dump(
            mode="json"
        ),
        "training_metadata": metadata.model_dump(
            mode="json"
        ),
    }

# ============================================================
# Successful training completion
# ============================================================



def complete_training_run(
    db: Session,
    context: TrainingExecutionContext,
    result: TrainingResult,
    settings: Settings,
) -> TrainingRunResponse:
    """Persist a successful training run and register its fitted pipeline."""

    artifact = None
    try:
        payload = serialize_training_result(result)

        try:
            artifact = prepare_model_artifact(
                pipeline=result.fitted_pipeline,
                settings=settings,
            )

        except (ModelStorageError, OSError, MemoryError) as exc:
            raise TrainingArtifactError(
                "The trained model artifact could not be saved."
            ) from exc

        run = get_owned_training_run(
            db=db,
            user_id=context.user_id,
            experiment_id=context.experiment_id,
            run_id=context.run_id,
            lock=True,
        )

        if run.status != "running":
            raise InvalidTrainingRunStateError(
                "Only running training runs can be completed."
            )

        if (
            result.config.model_dump(mode="json")
            != run.configuration_snapshot
        ):
            raise InvalidTrainingResultError(
                "Training configuration does not match the snapshot."
            )

        if (
            context.dataset.sha256_checksum
            != run.dataset_checksum
        ):
            raise InvalidTrainingResultError(
                "Dataset checksum does not match the snapshot."
            )

        if result.total_size != context.dataset.row_count:
            raise InvalidTrainingResultError(
                "Training sample count does not match the dataset."
            )

        run.status = "succeeded"

        run.best_model_name = payload["best_model_name"]

        run.best_cv_score = payload["best_cv_score"]

        run.selection_result = payload["selection_result"]

        run.evaluation_result = payload["evaluation_result"]

        run.training_metadata = payload["training_metadata"]

        run.error_message = None

        run.completed_at = db.scalar(
            select(
                func.greatest(
                    func.clock_timestamp(),
                    TrainingRun.started_at,
                )
            ).where(
                TrainingRun.id == run.id
            )
        )

        response = TrainingRunResponse.model_validate(run)

        db.flush()
        try:
            register_trained_model(
                db=db,
                user_id=context.user_id,
                experiment_id=context.experiment_id,
                run=run,
                pipeline=result.fitted_pipeline,
                artifact=artifact,
            )

        except (
            InvalidModelRegistrationError,
            ModelRegistrationConflictError,
            ModelVersionLimitError,
            ModelStorageError,
        ) as exc:
            raise TrainingArtifactError(
                "The trained model could not be registered."
            ) from exc

    except ValidationError as exc:
        db.rollback()

        if artifact is not None:
            cleanup_model_artifact(
                artifact_filename=artifact.artifact_filename,
                settings=settings,
            )

        raise InvalidTrainingResultError(
            "Training results failed consistency validation."
        ) from exc

    except Exception:
        db.rollback()

        if artifact is not None:
            cleanup_model_artifact(
                artifact_filename=artifact.artifact_filename,
                settings=settings,
            )

        raise

    # The training run, model version and registry metadata
    # must be committed together.

    try:
        db.commit()

    except Exception as exc:
        db.rollback()

        logger.warning(
            "Training result commit failed for run %s (%s). "
            "Model artifact retained.",
            context.run_id,
            type(exc).__name__,
        )

        raise TrainingRunPersistenceError(
            "Training result commit failed."
        ) from None

    return response

# ============================================================
# Failed training completion
# ============================================================


def fail_training_run(
    db: Session,
    context: TrainingExecutionContext,
    error_message: str,
    *,
    selection_result: dict | None = None,
) -> TrainingRunResponse:
    """Persist a failed execution and available diagnostics."""

    try:
        run = get_owned_training_run(
            db=db,
            user_id=context.user_id,
            experiment_id=context.experiment_id,
            run_id=context.run_id,
            lock=True,
        )

        if run.status != "running":
            raise InvalidTrainingRunStateError(
                "Only running training runs can be marked as failed."
            )

        if (
            not isinstance(error_message, str)
            or not error_message.strip()
            or len(error_message) > 1000
        ):
            raise ValueError(
                "A valid failure message is required."
            )

        run.status = "failed"

        run.error_message = error_message

        run.best_model_name = None

        run.best_cv_score = None

        run.selection_result = selection_result

        run.evaluation_result = None

        run.training_metadata = None

        run.completed_at = db.scalar(
            select(
                func.greatest(
                    func.clock_timestamp(),
                    TrainingRun.started_at,
                )
            ).where(
                TrainingRun.id == run.id
            )
        )

        db.flush()
        db.refresh(run)

        response = TrainingRunResponse.model_validate(
            run
        )

        db.commit()

        return response

    except Exception:
        db.rollback()
        raise

# ============================================================
# Training execution orchestration
# ============================================================


def execute_training_run(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    settings: Settings,
) -> TrainingRunResponse:
    """Execute and persist an automated classification run."""

    context = create_running_training_run(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
    )

    failure_message = None

    selection_diagnostics = None

    result = None

    # The running state has already been committed.
    # Dataset loading and model fitting do not require
    # an active database transaction.

    try:
        dataframe = load_dataset_dataframe(
            dataset=context.dataset,
            settings=settings,
        )

        result = train_classification_model(
            dataframe=dataframe,
            config=context.configuration,
        )

    except DatasetLoadError:
        failure_message = (
            "Dataset could not be loaded or failed "
            "integrity verification."
        )

    except DataPreparationError:
        failure_message = (
            "Dataset or preprocessing configuration "
            "is unsuitable for classification."
        )

    except ModelSelectionError:
        failure_message = (
            "Cross-validation could not be performed "
            "with the selected configuration."
        )

    except NoSuccessfulModelError as exc:
        failure_message = (
            "No candidate model completed "
            "cross-validation successfully."
        )

        try:
            selection_diagnostics = (
                serialize_selection_result(
                    exc.selection_result
                )
            )

        except Exception as diagnostic_error:
            logger.warning(
                "Could not serialize diagnostics for "
                "training run %s (%s).",
                context.run_id,
                type(diagnostic_error).__name__,
            )

    except FinalTrainingError:
        failure_message = (
            "The selected model could not be trained."
        )

    except FinalEvaluationError:
        failure_message = (
            "Final holdout evaluation could not be completed."
        )

    except MemoryError:
        failure_message = (
            "Training exceeded available memory resources."
        )

    except TrainingError:
        failure_message = (
            "Automated model training could not be completed."
        )

    except Exception as exc:
        logger.error(
            "Unexpected training failure for run %s (%s).",
            context.run_id,
            type(exc).__name__,
        )

        failure_message = (
            "An unexpected error occurred during training."
        )

    if failure_message is not None:
        try:
            return fail_training_run(
                db=db,
                context=context,
                error_message=failure_message,
                selection_result=selection_diagnostics,
            )

        except Exception as exc:
            logger.error(
                "Could not persist failed training run %s (%s).",
                context.run_id,
                type(exc).__name__,
            )

            raise TrainingRunPersistenceError(
                "Training failure could not be recorded."
            ) from exc


    try:
        return complete_training_run(
            db=db,
            context=context,
            result=result,
            settings=settings,
        )

    except TrainingArtifactError as artifact_error:
        logger.warning(
            "Model artifact persistence failed for run %s.",
            context.run_id,
        )

        try:
            return fail_training_run(
                db=db,
                context=context,
                error_message=str(artifact_error),
            )

        except Exception as exc:
            logger.error(
                "Could not persist artifact failure "
                "for training run %s (%s).",
                context.run_id,
                type(exc).__name__,
            )

            raise TrainingRunPersistenceError(
                "Training failure could not be recorded."
            ) from exc

    except InvalidTrainingResultError:

        logger.warning(
            "Training result validation failed for run %s.",
            context.run_id,
        )

        try:
            return fail_training_run(
                db=db,
                context=context,
                error_message=(
                    "Training results failed "
                    "consistency validation."
                ),
            )

        except Exception as exc:
            logger.error(
                "Could not persist validation failure "
                "for training run %s (%s).",
                context.run_id,
                type(exc).__name__,
            )

            raise TrainingRunPersistenceError(
                "Training failure could not be recorded."
            ) from exc

    except Exception as exc:
        logger.error(
            "Could not persist successful training run %s (%s).",
            context.run_id,
            type(exc).__name__,
        )

        raise TrainingRunPersistenceError(
            "Training results could not be recorded."
        ) from exc



# ============================================================
# Training run retrieval
# ============================================================


def get_training_run(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    run_id: UUID,
) -> TrainingRunResponse:
    """Retrieve complete details of an owned training run."""

    run = get_owned_training_run(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
        run_id=run_id,
    )

    return TrainingRunResponse.model_validate(
        run
    )

# ============================================================
# Paginated training run history
# ============================================================


def list_training_runs(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    *,
    limit: int = 20,
    offset: int = 0,
) -> TrainingRunListResponse:
    """Retrieve paginated training history for an owned experiment."""

    if not 1 <= limit <= 100:
        raise ValueError(
            "Limit must be between 1 and 100."
        )

    if offset < 0:
        raise ValueError(
            "Offset cannot be negative."
        )

    get_owned_experiment(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
    )

    statement = (
        select(
            TrainingRun.id,
            TrainingRun.experiment_id,
            TrainingRun.status,
            TrainingRun.best_model_name,
            TrainingRun.best_cv_score,
            TrainingRun.error_message,
            TrainingRun.created_at,
            TrainingRun.started_at,
            TrainingRun.completed_at,
            func.count().over().label("total_count"),
        )
        .where(
            TrainingRun.experiment_id == experiment_id
        )
        .order_by(
            TrainingRun.created_at.desc(),
            TrainingRun.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )

    rows = db.execute(
        statement
    ).mappings().all()

    if rows:
        total = rows[0]["total_count"]

        runs = [
            TrainingRunSummaryResponse.model_validate({
                field: row[field]
                for field in (
                    TrainingRunSummaryResponse.model_fields
                )
            })
            for row in rows
        ]

    else:
        total = db.scalar(
            select(func.count())
            .select_from(TrainingRun)
            .where(
                TrainingRun.experiment_id == experiment_id
            )
        )

        runs = []

    return TrainingRunListResponse(
        experiment_id=experiment_id,
        runs=runs,
        total=total,
        limit=limit,
        offset=offset,
    )
