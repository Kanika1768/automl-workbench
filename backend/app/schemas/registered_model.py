
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.schemas.training import (
    ExperimentConfig,
    ModelName,
    SelectionMetric,
)

from app.schemas.training_run import (
    ClassLabel,
    MetricScore,
    ClassificationEvaluationResponse,
    TrainingMetadataResponse,
)


# ============================================================
# Reusable field types
# ============================================================


ArtifactChecksum = Annotated[
    str,
    StringConstraints(
        strict=True,
        min_length=64,
        max_length=64,
        pattern=r"^[0-9a-f]{64}$",
    ),
]


ModelVersion = Annotated[
    int,
    Field(
        strict=True,
        ge=1,
        le=2147483647,
    ),
]


ArtifactSize = Annotated[
    int,
    Field(
        strict=True,
        gt=0,
        le=9223372036854775807,
    ),
]


SerializationFormat = Literal["joblib"]


# ============================================================
# Shared response configuration
# ============================================================


class RegisteredModelResponseBase(BaseModel):
    """Shared validation settings for registry responses."""

    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        allow_inf_nan=False,
    )


# ============================================================
# Lightweight registered model response
# ============================================================


class RegisteredModelSummaryResponse(
    RegisteredModelResponseBase
):
    """Lightweight metadata for a registered ML model."""

    id: UUID

    training_run_id: UUID

    experiment_id: UUID

    model_name: ModelName

    version: ModelVersion

    best_cv_score: MetricScore

    selection_metric: SelectionMetric

    artifact_size_bytes: ArtifactSize

    serialization_format: SerializationFormat

    class_labels: list[ClassLabel] = Field(
        min_length=2,
        max_length=100,
    )

    created_at: datetime

    @field_validator("class_labels", mode="before")
    @classmethod
    def validate_raw_class_labels(cls, value):
        """Reject unsupported labels before type coercion."""

        if not isinstance(value, (list, tuple)):
            raise ValueError(
                "Class labels must be an array."
            )

        for label in value:
            if type(label) not in (
                str,
                bool,
                int,
                float,
            ):
                raise ValueError(
                    "Class labels must contain supported "
                    "scalar values."
                )

        return value

    @model_validator(mode="after")
    def validate_summary(self):
        """Validate registered model metadata."""

        if self.created_at.utcoffset() is None:
            raise ValueError(
                "Model registration timestamp must "
                "be timezone-aware."
            )

        if len(set(self.class_labels)) != len(
            self.class_labels
        ):
            raise ValueError(
                "Class labels must be unique."
            )

        string_labels = [
            isinstance(label, str)
            for label in self.class_labels
        ]

        if any(string_labels) and not all(
            string_labels
        ):
            raise ValueError(
                "String and non-string class labels "
                "cannot be mixed."
            )

        return self


# ============================================================
# Detailed registered model response
# ============================================================


class RegisteredModelResponse(
    RegisteredModelSummaryResponse
):
    """Complete metadata for a registered ML pipeline."""

    artifact_checksum: ArtifactChecksum

    dataset_checksum: ArtifactChecksum

    configuration_snapshot: ExperimentConfig

    environment_metadata: dict[str, str]

    evaluation_result: ClassificationEvaluationResponse

    training_metadata: TrainingMetadataResponse

    @model_validator(mode="after")
    def validate_model_details(self):
        """Validate consistency across registered model data."""

        config = self.configuration_snapshot

        training_config = config.training

        metadata = self.training_metadata

        evaluation = self.evaluation_result

        # Validate environment metadata.

        if not self.environment_metadata:
            raise ValueError(
                "Environment metadata cannot be empty."
            )

        if any(
            not key.strip() or not value.strip()
            for key, value
            in self.environment_metadata.items()
        ):
            raise ValueError(
                "Environment metadata cannot contain "
                "blank keys or values."
            )

        # Validate the selected model.

        if (
            self.model_name
            not in training_config.selected_models
        ):
            raise ValueError(
                "Registered model is not included "
                "in the configuration snapshot."
            )

        if (
            self.selection_metric
            != training_config.selection_metric
        ):
            raise ValueError(
                "Selection metric does not match "
                "the configuration snapshot."
            )

        parameter_schema = getattr(
            training_config.hyperparameters,
            self.model_name,
        )

        expected_hyperparameters = parameter_schema.model_dump(
            mode="json"
        )

        actual_hyperparameters = (
            metadata.best_model_hyperparameters
        )

        if training_config.optimization.enabled:

            validated_parameters = type(
                parameter_schema
            ).model_validate(actual_hyperparameters)

            if (
                validated_parameters.model_dump(mode="json")
                != actual_hyperparameters
            ):
                raise ValueError(
                    "Optimized model hyperparameters must "
                    "contain a complete configuration."
                )

        else:

            if (
                actual_hyperparameters
                != expected_hyperparameters
            ):
                raise ValueError(
                    "Model hyperparameters do not match "
                    "the configuration snapshot."
                )

        # Validate class labels and class counts.

        if len(self.class_labels) != metadata.class_count:
            raise ValueError(
                "Registered class count does not match "
                "training metadata."
            )

        if len(self.class_labels) != evaluation.class_count:
            raise ValueError(
                "Registered class count does not match "
                "evaluation results."
            )

        if self.class_labels != list(
            evaluation.confusion_matrix.labels
        ):
            raise ValueError(
                "Registered class labels do not match "
                "evaluation class labels."
            )

        # Validate dataset and evaluation consistency.

        if metadata.test_size != evaluation.sample_count:
            raise ValueError(
                "Evaluation sample count does not match "
                "the holdout dataset size."
            )

        # Validate feature selection configuration.

        feature_config = (
            config.data_preparation.feature_selection
        )

        if (
            metadata.target_column
            != feature_config.target_column
        ):
            raise ValueError(
                "Target column does not match "
                "the configuration snapshot."
            )

        if (
            metadata.excluded_columns
            != feature_config.excluded_columns
        ):
            raise ValueError(
                "Excluded columns do not match "
                "the configuration snapshot."
            )

        return self


# ============================================================
# Paginated model registry response
# ============================================================


class RegisteredModelListResponse(
    RegisteredModelResponseBase
):
    """Paginated collection of registered ML models."""

    models: list[RegisteredModelSummaryResponse]

    total: int = Field(
        strict=True,
        ge=0,
    )

    limit: int = Field(
        strict=True,
        ge=1,
        le=100,
    )

    offset: int = Field(
        strict=True,
        ge=0,
        le=2147483647,
    )

    @model_validator(mode="after")
    def validate_pagination(self):
        """Validate pagination and registry uniqueness."""

        count = len(self.models)

        if count > self.limit:
            raise ValueError(
                "Returned models cannot exceed "
                "the page limit."
            )

        if count > max(
            0,
            self.total - self.offset,
        ):
            raise ValueError(
                "Returned models exceed "
                "available records."
            )

        model_ids = [
            model.id
            for model in self.models
        ]

        if len(model_ids) != len(set(model_ids)):
            raise ValueError(
                "Registered model identifiers "
                "must be unique."
            )

        training_run_ids = [
            model.training_run_id
            for model in self.models
        ]

        if len(training_run_ids) != len(
            set(training_run_ids)
        ):
            raise ValueError(
                "Training run identifiers "
                "must be unique."
            )

        experiment_versions = [
            (
                model.experiment_id,
                model.version,
            )
            for model in self.models
        ]

        if len(experiment_versions) != len(
            set(experiment_versions)
        ):
            raise ValueError(
                "Model versions must be unique "
                "within an experiment."
            )

        return self
