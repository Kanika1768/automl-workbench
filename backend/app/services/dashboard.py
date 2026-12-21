
from uuid import UUID

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, aliased

from app.models.dataset import Dataset
from app.models.experiment import Experiment
from app.models.training_run import TrainingRun
from app.models.registered_model import RegisteredModel

from app.schemas.dashboard import (
    DashboardStatistics,
    DashboardTrainingRunCounts,
    DashboardDatasetSummary,
    DashboardExperimentSummary,
    DashboardModelSummary,
    DashboardSummaryResponse,
)


RECENT_RESOURCE_LIMIT = 5


# ============================================================
# Workspace statistics
# ============================================================


def _count_datasets(
    db: Session,
    user_id: UUID,
) -> int:
    """Count datasets owned by the authenticated user."""

    statement = (
        select(func.count(Dataset.id))
        .where(Dataset.user_id == user_id)
    )

    return db.execute(statement).scalar_one()


def _count_experiments(
    db: Session,
    user_id: UUID,
) -> int:
    """Count experiments belonging to owned datasets."""

    statement = (
        select(func.count(Experiment.id))
        .select_from(Experiment)
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(Dataset.user_id == user_id)
    )

    return db.execute(statement).scalar_one()


def _get_training_run_counts(
    db: Session,
    user_id: UUID,
) -> DashboardTrainingRunCounts:
    """Aggregate owned training runs by lifecycle status."""

    statement = (
        select(
            TrainingRun.status,
            func.count(TrainingRun.id),
        )
        .select_from(TrainingRun)
        .join(
            Experiment,
            TrainingRun.experiment_id == Experiment.id,
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(Dataset.user_id == user_id)
        .group_by(TrainingRun.status)
    )

    counts = dict(
        db.execute(statement).all()
    )

    return DashboardTrainingRunCounts(
        pending=counts.get("pending", 0),
        running=counts.get("running", 0),
        succeeded=counts.get("succeeded", 0),
        failed=counts.get("failed", 0),
    )


def _count_registered_models(
    db: Session,
    user_id: UUID,
) -> int:
    """Count registered models belonging to owned experiments."""

    statement = (
        select(func.count(RegisteredModel.id))
        .select_from(RegisteredModel)
        .join(
            Experiment,
            RegisteredModel.experiment_id == Experiment.id,
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(Dataset.user_id == user_id)
    )

    return db.execute(statement).scalar_one()


# ============================================================
# Recent datasets
# ============================================================


def _get_recent_datasets(
    db: Session,
    user_id: UUID,
) -> list[DashboardDatasetSummary]:
    """Retrieve the latest owned dataset summaries."""

    statement = (
        select(
            Dataset.id,
            Dataset.name,
            Dataset.row_count,
            Dataset.column_count,
            Dataset.file_size_bytes,
            Dataset.created_at,
        )
        .where(Dataset.user_id == user_id)
        .order_by(
            Dataset.created_at.desc(),
            Dataset.id.desc(),
        )
        .limit(RECENT_RESOURCE_LIMIT)
    )

    rows = db.execute(statement).mappings().all()

    return [
        DashboardDatasetSummary.model_validate(row)
        for row in rows
    ]


# ============================================================
# Recent experiments
# ============================================================


def _get_recent_experiments(
    db: Session,
    user_id: UUID,
) -> list[DashboardExperimentSummary]:
    """Retrieve recent experiments and their latest run status."""

    latest_run = aliased(TrainingRun)

    latest_run_id = (
        select(TrainingRun.id)
        .where(
            TrainingRun.experiment_id == Experiment.id
        )
        .order_by(
            TrainingRun.created_at.desc(),
            TrainingRun.id.desc(),
        )
        .limit(1)
        .correlate(Experiment)
        .scalar_subquery()
    )

    statement = (
        select(
            Experiment.id,
            Experiment.name,
            Experiment.dataset_id,
            Dataset.name.label("dataset_name"),
            func.coalesce(
                latest_run.status,
                "not_started",
            ).label("status"),
            latest_run.id.label("latest_run_id"),
            Experiment.created_at,
        )
        .select_from(Experiment)
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .outerjoin(
            latest_run,
            latest_run.id == latest_run_id,
        )
        .where(Dataset.user_id == user_id)
        .order_by(
            Experiment.created_at.desc(),
            Experiment.id.desc(),
        )
        .limit(RECENT_RESOURCE_LIMIT)
    )

    rows = db.execute(statement).mappings().all()

    return [
        DashboardExperimentSummary.model_validate(row)
        for row in rows
    ]


# ============================================================
# Recent registered models
# ============================================================


def _get_recent_models(
    db: Session,
    user_id: UUID,
) -> list[DashboardModelSummary]:
    """Retrieve recent registered model summaries."""

    selection_metric = (
        TrainingRun.configuration_snapshot[
            "training"
        ][
            "selection_metric"
        ].as_string()
    )

    statement = (
        select(
            RegisteredModel.id,
            RegisteredModel.experiment_id,
            Experiment.name.label("experiment_name"),
            RegisteredModel.training_run_id,
            TrainingRun.best_model_name.label("model_name"),
            RegisteredModel.version,
            TrainingRun.best_cv_score,
            selection_metric.label("selection_metric"),
            RegisteredModel.created_at,
        )
        .select_from(RegisteredModel)
        .join(
            TrainingRun,
            and_(
                RegisteredModel.training_run_id
                == TrainingRun.id,
                RegisteredModel.experiment_id
                == TrainingRun.experiment_id,
            ),
        )
        .join(
            Experiment,
            RegisteredModel.experiment_id == Experiment.id,
        )
        .join(
            Dataset,
            Experiment.dataset_id == Dataset.id,
        )
        .where(Dataset.user_id == user_id)
        .order_by(
            RegisteredModel.created_at.desc(),
            RegisteredModel.id.desc(),
        )
        .limit(RECENT_RESOURCE_LIMIT)
    )

    rows = db.execute(statement).mappings().all()

    return [
        DashboardModelSummary.model_validate(row)
        for row in rows
    ]


# ============================================================
# Complete dashboard summary
# ============================================================


def get_dashboard_summary(
    db: Session,
    user_id: UUID,
) -> DashboardSummaryResponse:
    """Return the authenticated user's workspace overview."""

    training_run_counts = _get_training_run_counts(
        db=db,
        user_id=user_id,
    )

    total_training_runs = (
        training_run_counts.pending
        + training_run_counts.running
        + training_run_counts.succeeded
        + training_run_counts.failed
    )

    statistics = DashboardStatistics(
        total_datasets=_count_datasets(
            db=db,
            user_id=user_id,
        ),
        total_experiments=_count_experiments(
            db=db,
            user_id=user_id,
        ),
        total_training_runs=total_training_runs,
        total_registered_models=_count_registered_models(
            db=db,
            user_id=user_id,
        ),
    )

    return DashboardSummaryResponse(
        statistics=statistics,
        training_run_counts=training_run_counts,
        recent_datasets=_get_recent_datasets(
            db=db,
            user_id=user_id,
        ),
        recent_experiments=_get_recent_experiments(
            db=db,
            user_id=user_id,
        ),
        recent_models=_get_recent_models(
            db=db,
            user_id=user_id,
        ),
    )
