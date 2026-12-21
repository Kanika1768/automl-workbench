
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field
from app.schemas.training import ModelName, SelectionMetric

DashboardExperimentStatus = Literal[
    "not_started",
    "pending",
    "running",
    "succeeded",
    "failed",
]



class DashboardStatistics(BaseModel):
    """Current resource counts for an authenticated workspace."""

    total_datasets: int = Field(ge=0)
    total_experiments: int = Field(ge=0)
    total_training_runs: int = Field(ge=0)
    total_registered_models: int = Field(ge=0)


class DashboardTrainingRunCounts(BaseModel):
    """Training run counts grouped by lifecycle status."""

    pending: int = Field(ge=0)
    running: int = Field(ge=0)
    succeeded: int = Field(ge=0)
    failed: int = Field(ge=0)


class DashboardDatasetSummary(BaseModel):
    """Lightweight representation of a recently uploaded dataset."""

    id: UUID
    name: str

    row_count: int = Field(gt=0)
    column_count: int = Field(gt=0)

    file_size_bytes: int = Field(gt=0)

    created_at: datetime


class DashboardExperimentSummary(BaseModel):
    """Experiment summary with its latest training run status."""

    id: UUID
    name: str

    dataset_id: UUID
    dataset_name: str

    status: DashboardExperimentStatus

    latest_run_id: UUID | None = None

    created_at: datetime


class DashboardModelSummary(BaseModel):
    """Lightweight representation of a registered model."""

    id: UUID

    experiment_id: UUID
    experiment_name: str

    training_run_id: UUID

    model_name: ModelName
    selection_metric: SelectionMetric

    version: int = Field(ge=1)

    best_cv_score: float = Field(
        ge=0,
        le=1,
        allow_inf_nan=False,
    )

    created_at: datetime


class DashboardSummaryResponse(BaseModel):
    """Complete authenticated workspace dashboard response."""

    statistics: DashboardStatistics

    training_run_counts: DashboardTrainingRunCounts

    recent_datasets: list[DashboardDatasetSummary] = Field(
        max_length=5,
    )

    recent_experiments: list[DashboardExperimentSummary] = Field(
        max_length=5,
    )

    recent_models: list[DashboardModelSummary] = Field(
        max_length=5,
    )
