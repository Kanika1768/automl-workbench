
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.dataset import Dataset
from app.models.experiment import Experiment
from app.models.training_run import TrainingRun

from app.schemas.experiment import (
    ExperimentCreateRequest,
    ExperimentUpdateRequest,
    ExperimentResponse,
    ExperimentListResponse,
)

from app.schemas.training import ExperimentConfig

from app.services.dataset import get_owned_dataset
from app.models.registered_model import RegisteredModel

ACTIVE_RUN_STATUSES = ("pending", "running")


# ============================================================
# Service exceptions
# ============================================================


class ExperimentNotFoundError(LookupError):
    """Raised when an owned experiment cannot be found."""


class InvalidExperimentConfigurationError(ValueError):
    """Raised when configuration conflicts with dataset metadata."""


class ExperimentHasActiveRunError(RuntimeError):
    """Raised when an experiment has an active training run."""

class ExperimentHasRegisteredModelsError(RuntimeError):
    """Raised when an experiment contains registered models."""


# ============================================================
# Configuration validation
# ============================================================


def validate_experiment_configuration(
    dataset: Dataset,
    configuration: ExperimentConfig,
) -> None:
    """Validate feature selection against dataset metadata."""

    feature_selection = (
        configuration.data_preparation.feature_selection
    )

    target_column = feature_selection.target_column

    excluded_columns = set(
        feature_selection.excluded_columns
    )

    available_columns = set(dataset.column_names)

    if target_column not in available_columns:
        raise InvalidExperimentConfigurationError(
            "Target column does not exist in the dataset."
        )

    unknown_columns = (
        excluded_columns - available_columns
    )

    if unknown_columns:
        raise InvalidExperimentConfigurationError(
            "One or more excluded columns do not exist "
            "in the dataset."
        )

    remaining_features = (
        available_columns
        - excluded_columns
        - {target_column}
    )

    if not remaining_features:
        raise InvalidExperimentConfigurationError(
            "At least one feature column must remain "
            "after feature selection."
        )


# ============================================================
# Ownership enforcement
# ============================================================


def get_owned_experiment(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    lock: bool = False,
) -> Experiment:
    """Retrieve an experiment belonging to the current user."""

    statement = (
        select(Experiment)
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(
            Experiment.id == experiment_id,
            Dataset.user_id == user_id,
        )
        .execution_options(populate_existing=True)
    )

    if lock:
        statement = statement.with_for_update(
            of=Experiment
        )

    experiment = db.scalar(statement)

    if experiment is None:
        raise ExperimentNotFoundError(
            "Experiment not found."
        )

    return experiment


# ============================================================
# Experiment creation
# ============================================================


def create_experiment(
    db: Session,
    user_id: UUID,
    request: ExperimentCreateRequest,
) -> ExperimentResponse:
    """Create an experiment for an owned dataset."""

    try:
        dataset = get_owned_dataset(
            db=db,
            user_id=user_id,
            dataset_id=request.dataset_id,
            lock=True,
        )

        validate_experiment_configuration(
            dataset=dataset,
            configuration=request.configuration,
        )

        experiment = Experiment(
            dataset_id=dataset.id,
            name=request.name,
            description=request.description,
            configuration=request.configuration.model_dump(
                mode="json"
            ),
        )

        db.add(experiment)
        db.flush()
        db.refresh(experiment)

        response = ExperimentResponse.model_validate(
            experiment
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    return response


# ============================================================
# Experiment retrieval
# ============================================================


def get_experiment(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
) -> ExperimentResponse:
    """Return an owned experiment."""

    experiment = get_owned_experiment(
        db=db,
        user_id=user_id,
        experiment_id=experiment_id,
    )

    return ExperimentResponse.model_validate(
        experiment
    )


# ============================================================
# Experiment listing
# ============================================================


def list_experiments(
    db: Session,
    user_id: UUID,
    limit: int = 20,
    offset: int = 0,
) -> ExperimentListResponse:
    """Return paginated experiments belonging to a user."""

    if not 1 <= limit <= 100:
        raise ValueError(
            "Limit must be between 1 and 100."
        )

    if offset < 0:
        raise ValueError(
            "Offset cannot be negative."
        )

    statement = (
        select(
            Experiment,
            func.count().over().label("total_count"),
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(
            Dataset.user_id == user_id,
        )
        .order_by(
            Experiment.created_at.desc(),
            Experiment.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )

    rows = db.execute(statement).all()

    if rows:
        total = rows[0][1]

        experiments = [
            ExperimentResponse.model_validate(row[0])
            for row in rows
        ]

    else:
        total = db.scalar(
            select(func.count())
            .select_from(Experiment)
            .join(
                Dataset,
                Experiment.dataset_id == Dataset.id,
            )
            .where(
                Dataset.user_id == user_id,
            )
        ) or 0

        experiments = []

    return ExperimentListResponse(
        experiments=experiments,
        total=total,
        limit=limit,
        offset=offset,
    )


# ============================================================
# Experiment updates
# ============================================================


def update_experiment(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
    request: ExperimentUpdateRequest,
) -> ExperimentResponse:
    """Update experiment details without modifying run history."""

    try:
        experiment = get_owned_experiment(
            db=db,
            user_id=user_id,
            experiment_id=experiment_id,
            lock=True,
        )

        fields = request.model_fields_set

        if "configuration" in fields:
            if request.configuration is None:
                raise InvalidExperimentConfigurationError(
                    "Experiment configuration cannot be null."
                )

            dataset = get_owned_dataset(
                db=db,
                user_id=user_id,
                dataset_id=experiment.dataset_id,
            )

            validate_experiment_configuration(
                dataset=dataset,
                configuration=request.configuration,
            )

            experiment.configuration = (
                request.configuration.model_dump(
                    mode="json"
                )
            )

        if "name" in fields:
            if request.name is None:
                raise ValueError(
                    "Experiment name cannot be null."
                )

            experiment.name = request.name

        if "description" in fields:
            experiment.description = request.description

        if db.is_modified(experiment):
            experiment.updated_at = func.clock_timestamp()

        db.flush()
        db.refresh(experiment)

        response = ExperimentResponse.model_validate(
            experiment
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    return response


# ============================================================
# Active training run detection
# ============================================================


def has_active_training_run(
    db: Session,
    experiment_id: UUID,
) -> bool:
    """Check whether an experiment has an active execution."""

    statement = select(
        select(TrainingRun.id)
        .where(
            TrainingRun.experiment_id == experiment_id,
            TrainingRun.status.in_(ACTIVE_RUN_STATUSES),
        )
        .exists()
    )

    return bool(db.scalar(statement))

def has_registered_models(
    db: Session,
    experiment_id: UUID,
) -> bool:
    """Check whether an experiment contains registered models."""

    statement = select(
        select(RegisteredModel.id)
        .where(
            RegisteredModel.experiment_id == experiment_id
        )
        .exists()
    )

    return bool(db.scalar(statement))
# ============================================================
# Experiment deletion
# ============================================================



def delete_experiment(
    db: Session,
    user_id: UUID,
    experiment_id: UUID,
) -> None:
    """Delete an experiment without active runs or registered models."""

    try:
        experiment = get_owned_experiment(
            db=db,
            user_id=user_id,
            experiment_id=experiment_id,
            lock=True,
        )

        # Prevent deletion during active training.

        if has_active_training_run(
            db=db,
            experiment_id=experiment.id,
        ):
            raise ExperimentHasActiveRunError(
                "Cannot delete an experiment with an "
                "active training run."
            )

        # Protect registered model metadata and artifacts.

        if has_registered_models(
            db=db,
            experiment_id=experiment.id,
        ):
            raise ExperimentHasRegisteredModelsError(
                "Cannot delete an experiment containing "
                "registered models. Delete the registered "
                "models first."
            )

        db.delete(experiment)

        db.commit()

    except Exception:
        db.rollback()
        raise
