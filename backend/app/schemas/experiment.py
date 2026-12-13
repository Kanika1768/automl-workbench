
from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.schemas.training import ExperimentConfig


# ============================================================
# Reusable field types
# ============================================================


ExperimentName = Annotated[
    str,
    StringConstraints(
        strict=True,
        strip_whitespace=True,
        min_length=1,
        max_length=150,
    ),
]


ExperimentDescription = Annotated[
    str,
    StringConstraints(
        strict=True,
        strip_whitespace=True,
        max_length=2000,
    ),
]


# ============================================================
# Request schemas
# ============================================================


class ExperimentRequestBase(BaseModel):
    """Shared validation settings for experiment requests."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
    )


class ExperimentCreateRequest(ExperimentRequestBase):
    """Request for creating a new ML experiment."""

    dataset_id: UUID

    name: ExperimentName

    description: ExperimentDescription | None = None

    configuration: ExperimentConfig


class ExperimentUpdateRequest(ExperimentRequestBase):
    """Request for partially updating an existing experiment."""

    name: ExperimentName | None = None

    description: ExperimentDescription | None = None

    configuration: ExperimentConfig | None = None

    @model_validator(mode="after")
    def validate_update(self):
        """Reject empty updates and invalid explicit null values."""

        if not self.model_fields_set:
            raise ValueError(
                "At least one experiment field must be provided."
            )

        if "name" in self.model_fields_set and self.name is None:
            raise ValueError(
                "Experiment name cannot be null."
            )

        if (
            "configuration" in self.model_fields_set
            and self.configuration is None
        ):
            raise ValueError(
                "Experiment configuration cannot be null."
            )

        return self


# ============================================================
# Response schemas
# ============================================================


class ExperimentResponse(BaseModel):
    """Complete representation of a stored experiment."""

    model_config = ConfigDict(
        from_attributes=True,
        extra="forbid",
        allow_inf_nan=False,
    )

    id: UUID

    dataset_id: UUID

    name: ExperimentName

    description: ExperimentDescription | None

    configuration: ExperimentConfig

    created_at: datetime

    updated_at: datetime

    @model_validator(mode="after")
    def validate_timestamps(self):
        """Ensure experiment timestamps are timezone-aware and ordered."""

        if (
            self.created_at.utcoffset() is None
            or self.updated_at.utcoffset() is None
        ):
            raise ValueError(
                "Experiment timestamps must be timezone-aware."
            )

        if self.updated_at < self.created_at:
            raise ValueError(
                "Experiment update time cannot precede creation time."
            )

        return self


class ExperimentListResponse(BaseModel):
    """Paginated collection of experiments."""

    model_config = ConfigDict(
        extra="forbid",
    )

    experiments: list[ExperimentResponse]

    total: int = Field(ge=0)

    limit: int = Field(ge=1, le=100)

    offset: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_pagination(self):
        """Ensure pagination metadata matches the returned records."""

        count = len(self.experiments)

        if count > self.limit:
            raise ValueError(
                "Returned experiments cannot exceed the page limit."
            )

        if count > max(0, self.total - self.offset):
            raise ValueError(
                "Returned experiments exceed available records."
            )

        experiment_ids = [
            experiment.id
            for experiment in self.experiments
        ]

        if len(experiment_ids) != len(set(experiment_ids)):
            raise ValueError(
                "Experiment identifiers must be unique."
            )

        return self
