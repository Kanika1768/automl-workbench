
from datetime import datetime
from math import isclose
from statistics import mean, pstdev
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    computed_field,
    model_validator,
)

from app.schemas.dataset import Checksum

from app.schemas.training import (
    ExperimentConfig,
    ModelName,
    SelectionMetric,
)


# ============================================================
# Reusable types
# ============================================================


TrainingRunStatus = Literal[
    "pending",
    "running",
    "succeeded",
    "failed",
]


CandidateStatus = Literal[
    "success",
    "failed",
    "skipped",
]


MetricScore = Annotated[
    FiniteFloat,
    Field(strict=True, ge=0, le=1),
]


DurationSeconds = Annotated[
    FiniteFloat,
    Field(strict=True, ge=0),
]


NonNegativeInteger = Annotated[
    int,
    Field(strict=True, ge=0),
]


PositiveInteger = Annotated[
    int,
    Field(strict=True, gt=0),
]


ClassLabel = str | bool | int | FiniteFloat


HyperparameterValue = (
    str | bool | int | FiniteFloat | None
)


# ============================================================
# Shared response configuration
# ============================================================


class TrainingResponseBase(BaseModel):
    """Shared validation settings for training results."""

    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
        allow_inf_nan=False,
    )


# ============================================================
# Individual candidate results
# ============================================================


class CandidateResultResponse(TrainingResponseBase):
    """Cross-validation result for one candidate algorithm."""

    model_name: ModelName

    status: CandidateStatus

    selection_metric: SelectionMetric

    hyperparameters: dict[str, HyperparameterValue]

    fold_scores: tuple[MetricScore, ...] = Field(
        max_length=10,
    )

    mean_score: MetricScore | None

    std_score: MetricScore | None

    duration_seconds: DurationSeconds

    error_message: str | None = Field(
        max_length=1000,
    )

    @model_validator(mode="after")
    def validate_candidate_result(self):
        """Validate candidate status and score consistency."""

        if self.status == "success":

            if len(self.fold_scores) < 2:
                raise ValueError(
                    "Successful candidates require at least "
                    "two cross-validation scores."
                )

            if (
                self.mean_score is None
                or self.std_score is None
            ):
                raise ValueError(
                    "Successful candidates require mean "
                    "and standard deviation scores."
                )

            if self.error_message is not None:
                raise ValueError(
                    "Successful candidates cannot contain "
                    "an error message."
                )

            expected_mean = mean(self.fold_scores)

            expected_std = pstdev(self.fold_scores)

            if not isclose(
                self.mean_score,
                expected_mean,
                rel_tol=1e-9,
                abs_tol=1e-9,
            ):
                raise ValueError(
                    "Mean score does not match fold scores."
                )

            if not isclose(
                self.std_score,
                expected_std,
                rel_tol=1e-9,
                abs_tol=1e-9,
            ):
                raise ValueError(
                    "Standard deviation does not match "
                    "fold scores."
                )

        else:

            if self.fold_scores:
                raise ValueError(
                    "Unsuccessful candidates cannot contain "
                    "cross-validation scores."
                )

            if (
                self.mean_score is not None
                or self.std_score is not None
            ):
                raise ValueError(
                    "Unsuccessful candidates cannot contain "
                    "aggregate scores."
                )

            if (
                self.error_message is None
                or not self.error_message.strip()
            ):
                raise ValueError(
                    "Unsuccessful candidates require "
                    "an explanatory message."
                )

        return self


# ============================================================
# Hyperparameter optimization results
# ============================================================


class OptimizationTrialResponse(TrainingResponseBase):
    """Cross-validation diagnostics for one optimization trial."""

    trial_number: int = Field(
        strict=True,
        ge=0,
        le=29,
    )

    result: CandidateResultResponse


class ModelOptimizationResponse(TrainingResponseBase):
    """Complete optimization history for one algorithm."""

    model_name: ModelName

    baseline: CandidateResultResponse

    trials: tuple[OptimizationTrialResponse, ...] = Field(
        max_length=30,
    )

    best_candidate: CandidateResultResponse

    best_trial_number: int | None = Field(
        strict=True,
        ge=0,
        le=29,
    )

    requested_trials: int = Field(
        strict=True,
        ge=1,
        le=30,
    )

    timeout_seconds: int = Field(
        strict=True,
        ge=10,
        le=120,
    )

    duration_seconds: DurationSeconds

    @computed_field
    @property
    def completed_trials(self) -> int:
        return sum(
            trial.result.status == "success"
            for trial in self.trials
        )

    @computed_field
    @property
    def failed_trials(self) -> int:
        return sum(
            trial.result.status == "failed"
            for trial in self.trials
        )

    @computed_field
    @property
    def skipped_trials(self) -> int:
        return sum(
            trial.result.status == "skipped"
            for trial in self.trials
        )

    @model_validator(mode="after")
    def validate_optimization_result(self):
        """Validate trial history and winning configuration."""

        if len(self.trials) > self.requested_trials:
            raise ValueError(
                "Trial count exceeds the optimization budget."
            )

        trial_numbers = tuple(
            trial.trial_number
            for trial in self.trials
        )

        if trial_numbers != tuple(range(len(self.trials))):
            raise ValueError(
                "Optimization trial numbers must be consecutive."
            )

        candidates = (
            self.baseline,
            *(trial.result for trial in self.trials),
        )

        for candidate in candidates:

            if candidate.model_name != self.model_name:
                raise ValueError(
                    "Optimization candidate model is inconsistent."
                )

            if (
                candidate.selection_metric
                != self.baseline.selection_metric
            ):
                raise ValueError(
                    "Optimization selection metric is inconsistent."
                )

        successful = [
            (index, candidate)
            for index, candidate in enumerate(candidates)
            if candidate.status == "success"
        ]

        if successful:
            best_index, expected_candidate = min(
                successful,
                key=lambda item: (
                    -item[1].mean_score,
                    item[1].std_score,
                ),
            )

            expected_trial_number = (
                best_index - 1
                if best_index > 0
                else None
            )

        else:
            expected_candidate = self.baseline
            expected_trial_number = None

        if self.best_candidate != expected_candidate:
            raise ValueError(
                "Optimization winner does not match trial results."
            )

        if self.best_trial_number != expected_trial_number:
            raise ValueError(
                "Winning optimization trial number is inconsistent."
            )

        return self


# ============================================================
# Automated model selection results
# ============================================================


class ModelSelectionResponse(TrainingResponseBase):
    """Complete model comparison and ranking results."""

    selection_metric: SelectionMetric

    n_splits: int = Field(
        strict=True,
        ge=2,
        le=10,
    )

    cv_random_state: int = Field(
        strict=True,
        ge=0,
        le=4294967295,
    )

    candidates: tuple[
        CandidateResultResponse, ...
    ] = Field(
        min_length=1,
        max_length=5,
    )

    ranked_candidates: tuple[
        CandidateResultResponse, ...
    ] = Field(
        max_length=5,
    )

    best_model_name: ModelName | None

    total_duration_seconds: DurationSeconds

    optimization_results: tuple[
        ModelOptimizationResponse, ...
    ] = Field(
        default=(),
        max_length=5,
    )

    @computed_field
    @property
    def successful_count(self) -> int:
        return sum(
            candidate.status == "success"
            for candidate in self.candidates
        )

    @computed_field
    @property
    def failed_count(self) -> int:
        return sum(
            candidate.status == "failed"
            for candidate in self.candidates
        )

    @computed_field
    @property
    def skipped_count(self) -> int:
        return sum(
            candidate.status == "skipped"
            for candidate in self.candidates
        )

    @model_validator(mode="after")
    def validate_selection_result(self):
        """Validate model comparison and ranking consistency."""

        candidate_names = [
            candidate.model_name
            for candidate in self.candidates
        ]

        if len(candidate_names) != len(set(candidate_names)):
            raise ValueError(
                "Candidate model names must be unique."
            )

        for candidate in self.candidates:

            if (
                candidate.selection_metric
                != self.selection_metric
            ):
                raise ValueError(
                    "Candidate selection metric does not "
                    "match the experiment selection metric."
                )

            if candidate.status == "success":

                if len(candidate.fold_scores) != self.n_splits:
                    raise ValueError(
                        "Candidate fold count does not "
                        "match the configured CV splits."
                    )

        if self.optimization_results:

            optimization_names = [
                history.model_name
                for history in self.optimization_results
            ]

            if optimization_names != candidate_names:
                raise ValueError(
                    "Optimization histories must match "
                    "the selected candidate models."
                )

            for candidate, history in zip(
                self.candidates,
                self.optimization_results,
            ):

                if candidate != history.best_candidate:
                    raise ValueError(
                        "Candidate does not match the "
                        "optimization winner."
                    )

                evaluated_candidates = (
                    history.baseline,
                    *(trial.result for trial in history.trials),
                )

                for evaluated in evaluated_candidates:

                    if (
                        evaluated.selection_metric
                        != self.selection_metric
                    ):
                        raise ValueError(
                            "Optimization metric does not match "
                            "the selection metric."
                        )

                    if (
                        evaluated.status == "success"
                        and len(evaluated.fold_scores)
                        != self.n_splits
                    ):
                        raise ValueError(
                            "Optimization fold count does not "
                            "match configured CV splits."
                        )

        successful_candidates = [
            candidate
            for candidate in self.candidates
            if candidate.status == "success"
        ]

        expected_ranking = tuple(
            sorted(
                successful_candidates,
                key=lambda candidate: (
                    -candidate.mean_score,
                    candidate.std_score,
                ),
            )
        )

        if self.ranked_candidates != expected_ranking:
            raise ValueError(
                "Candidate ranking is inconsistent with "
                "cross-validation results."
            )

        expected_best_model = (
            expected_ranking[0].model_name
            if expected_ranking
            else None
        )

        if self.best_model_name != expected_best_model:
            raise ValueError(
                "Best model does not match the "
                "highest-ranked candidate."
            )

        return self



# ============================================================
# Classification evaluation metrics
# ============================================================


class ClassificationMetricsResponse(TrainingResponseBase):
    """Aggregate holdout classification metrics."""

    accuracy: MetricScore

    balanced_accuracy: MetricScore

    precision_macro: MetricScore

    recall_macro: MetricScore

    f1_macro: MetricScore

    f1_weighted: MetricScore


# ============================================================
# Confusion matrix
# ============================================================


class ConfusionMatrixResponse(TrainingResponseBase):
    """Confusion matrix with explicit class ordering."""

    labels: tuple[ClassLabel, ...] = Field(
        min_length=2,
        max_length=100,
    )

    matrix: tuple[
        tuple[NonNegativeInteger, ...], ...
    ]

    @model_validator(mode="after")
    def validate_matrix(self):
        """Validate matrix dimensions and class labels."""

        class_count = len(self.labels)

        if len(set(self.labels)) != class_count:
            raise ValueError(
                "Confusion matrix labels must be unique."
            )

        contains_strings = any(
            isinstance(label, str)
            for label in self.labels
        )

        contains_non_strings = any(
            not isinstance(label, str)
            for label in self.labels
        )

        if contains_strings and contains_non_strings:
            raise ValueError(
                "String and numerical labels cannot be mixed."
            )

        if len(self.matrix) != class_count:
            raise ValueError(
                "Confusion matrix row count must match "
                "the number of classes."
            )

        for row in self.matrix:
            if len(row) != class_count:
                raise ValueError(
                    "Confusion matrix must be square."
                )

        if sum(map(sum, self.matrix)) == 0:
            raise ValueError(
                "Confusion matrix must contain observations."
            )

        return self


# ============================================================
# Per-class classification report
# ============================================================


class ClassReportResponse(TrainingResponseBase):
    """Evaluation metrics for an individual class."""

    label: ClassLabel

    precision: MetricScore

    recall: MetricScore

    f1_score: MetricScore

    support: NonNegativeInteger


# ============================================================
# ROC-AUC results
# ============================================================


ROCAUCMethod = Literal[
    "binary_probability",
    "binary_decision_function",
    "multiclass_ovr_macro_probability",
]


class ROCAUCResponse(TrainingResponseBase):
    """ROC-AUC result and calculation availability."""

    available: bool = Field(strict=True)

    score: MetricScore | None

    method: ROCAUCMethod | None

    reason: str | None = Field(max_length=1000)

    @model_validator(mode="after")
    def validate_availability(self):
        """Validate available and unavailable ROC-AUC states."""

        if self.available:

            if self.score is None or self.method is None:
                raise ValueError(
                    "Available ROC-AUC requires a score "
                    "and calculation method."
                )

            if self.reason is not None:
                raise ValueError(
                    "Available ROC-AUC cannot contain "
                    "an unavailability reason."
                )

        else:

            if self.score is not None or self.method is not None:
                raise ValueError(
                    "Unavailable ROC-AUC cannot contain "
                    "a score or calculation method."
                )

            if self.reason is None or not self.reason.strip():
                raise ValueError(
                    "Unavailable ROC-AUC requires "
                    "an explanatory reason."
                )

        return self


# ============================================================
# Complete classification evaluation
# ============================================================


class ClassificationEvaluationResponse(TrainingResponseBase):
    """Validated evaluation of the untouched holdout dataset."""

    sample_count: PositiveInteger

    class_count: int = Field(
        strict=True,
        ge=2,
        le=100,
    )

    metrics: ClassificationMetricsResponse

    confusion_matrix: ConfusionMatrixResponse

    classification_report: tuple[
        ClassReportResponse, ...
    ]

    roc_auc: ROCAUCResponse

    prediction_duration_seconds: DurationSeconds

    @model_validator(mode="after")
    def validate_evaluation(self):
        """Verify consistency across evaluation results."""

        labels = self.confusion_matrix.labels

        matrix = self.confusion_matrix.matrix

        report = self.classification_report

        if len(labels) != self.class_count:
            raise ValueError(
                "Class count does not match matrix labels."
            )

        if len(report) != self.class_count:
            raise ValueError(
                "Classification report must contain "
                "one entry per class."
            )

        if sum(map(sum, matrix)) != self.sample_count:
            raise ValueError(
                "Confusion matrix total does not match "
                "evaluation sample count."
            )

        if tuple(item.label for item in report) != labels:
            raise ValueError(
                "Classification report labels must match "
                "confusion matrix class ordering."
            )

        def check_metric(actual, expected, name):
            if not isclose(
                actual,
                expected,
                rel_tol=1e-9,
                abs_tol=1e-9,
            ):
                raise ValueError(
                    f"{name} is inconsistent with "
                    "the confusion matrix."
                )

        # Validate each class against the confusion matrix.

        for index, item in enumerate(report):

            true_positives = matrix[index][index]

            actual_count = sum(matrix[index])

            predicted_count = sum(
                row[index]
                for row in matrix
            )

            if item.support != actual_count:
                raise ValueError(
                    "Class support does not match "
                    "confusion matrix row total."
                )

            expected_precision = (
                true_positives / predicted_count
                if predicted_count
                else 0.0
            )

            expected_recall = (
                true_positives / actual_count
                if actual_count
                else 0.0
            )

            denominator = actual_count + predicted_count

            expected_f1 = (
                2 * true_positives / denominator
                if denominator
                else 0.0
            )

            check_metric(
                item.precision,
                expected_precision,
                "Class precision",
            )

            check_metric(
                item.recall,
                expected_recall,
                "Class recall",
            )

            check_metric(
                item.f1_score,
                expected_f1,
                "Class F1 score",
            )

        # Validate aggregate metrics.

        correct_predictions = sum(
            matrix[index][index]
            for index in range(self.class_count)
        )

        expected_accuracy = (
            correct_predictions / self.sample_count
        )

        check_metric(
            self.metrics.accuracy,
            expected_accuracy,
            "Accuracy",
        )

        check_metric(
            self.metrics.precision_macro,
            mean(item.precision for item in report),
            "Macro precision",
        )

        check_metric(
            self.metrics.recall_macro,
            mean(item.recall for item in report),
            "Macro recall",
        )

        check_metric(
            self.metrics.f1_macro,
            mean(item.f1_score for item in report),
            "Macro F1",
        )

        expected_weighted_f1 = sum(
            item.f1_score * item.support
            for item in report
        ) / self.sample_count

        check_metric(
            self.metrics.f1_weighted,
            expected_weighted_f1,
            "Weighted F1",
        )

        observed_recalls = [
            item.recall
            for item in report
            if item.support > 0
        ]

        check_metric(
            self.metrics.balanced_accuracy,
            mean(observed_recalls),
            "Balanced accuracy",
        )

        # Validate ROC-AUC method compatibility.

        if self.roc_auc.available:

            if any(item.support == 0 for item in report):
                raise ValueError(
                    "ROC-AUC requires all trained classes "
                    "to be represented."
                )

            if self.class_count == 2:

                if self.roc_auc.method not in (
                    "binary_probability",
                    "binary_decision_function",
                ):
                    raise ValueError(
                        "Invalid binary ROC-AUC method."
                    )

            elif (
                self.roc_auc.method
                != "multiclass_ovr_macro_probability"
            ):
                raise ValueError(
                    "Invalid multiclass ROC-AUC method."
                )

        return self


# ============================================================
# Feature schema
# ============================================================


class FeatureSchemaResponse(TrainingResponseBase):
    """Feature names and preprocessing type assignments."""

    feature_columns: tuple[str, ...] = Field(
        min_length=1,
    )

    numerical_columns: tuple[str, ...]

    categorical_columns: tuple[str, ...]

    boolean_columns: tuple[str, ...]

    @model_validator(mode="after")
    def validate_feature_schema(self):
        """Ensure feature groups form a complete partition."""

        features = self.feature_columns

        grouped_features = (
            self.numerical_columns
            + self.categorical_columns
            + self.boolean_columns
        )

        if any(not name.strip() for name in features):
            raise ValueError(
                "Feature names cannot be blank."
            )

        if len(features) != len(set(features)):
            raise ValueError(
                "Feature names must be unique."
            )

        if len(grouped_features) != len(set(grouped_features)):
            raise ValueError(
                "Feature groups must not overlap "
                "or contain duplicate names."
            )

        if set(grouped_features) != set(features):
            raise ValueError(
                "Feature groups must cover exactly "
                "the selected feature columns."
            )

        return self


# ============================================================
# Training execution durations
# ============================================================


class TrainingDurationsResponse(TrainingResponseBase):
    """Execution durations for each training stage."""

    data_preparation_seconds: DurationSeconds

    model_selection_seconds: DurationSeconds

    final_training_seconds: DurationSeconds

    evaluation_seconds: DurationSeconds

    total_seconds: DurationSeconds

    @model_validator(mode="after")
    def validate_durations(self):
        """Ensure total duration covers all sequential stages."""

        stage_total = (
            self.data_preparation_seconds
            + self.model_selection_seconds
            + self.final_training_seconds
            + self.evaluation_seconds
        )

        if (
            stage_total > self.total_seconds
            and not isclose(
                stage_total,
                self.total_seconds,
                rel_tol=1e-9,
                abs_tol=1e-9,
            )
        ):
            raise ValueError(
                "Total duration cannot be shorter "
                "than the combined training stages."
            )

        return self


# ============================================================
# Training metadata
# ============================================================


class TrainingMetadataResponse(TrainingResponseBase):
    """Reproducibility and execution metadata."""

    best_model_hyperparameters: dict[
        str, HyperparameterValue
    ]

    feature_schema: FeatureSchemaResponse

    target_column: str = Field(min_length=1)

    excluded_columns: tuple[str, ...]

    train_size: PositiveInteger

    test_size: PositiveInteger

    total_size: PositiveInteger

    feature_count: PositiveInteger

    class_count: int = Field(
        strict=True,
        ge=2,
        le=100,
    )

    durations: TrainingDurationsResponse

    @model_validator(mode="after")
    def validate_metadata(self):
        """Verify dataset split and feature consistency."""

        if not self.target_column.strip():
            raise ValueError(
                "Target column cannot be blank."
            )

        if self.total_size != self.train_size + self.test_size:
            raise ValueError(
                "Total dataset size must equal "
                "training size plus test size."
            )

        if self.feature_count != len(
            self.feature_schema.feature_columns
        ):
            raise ValueError(
                "Feature count does not match feature schema."
            )

        if self.train_size < self.class_count:
            raise ValueError(
                "Training size cannot be smaller "
                "than the class count."
            )

        if self.test_size < self.class_count:
            raise ValueError(
                "Test size cannot be smaller "
                "than the class count."
            )

        features = set(
            self.feature_schema.feature_columns
        )

        excluded = set(self.excluded_columns)

        if len(excluded) != len(self.excluded_columns):
            raise ValueError(
                "Excluded columns must be unique."
            )

        if any(
            not name.strip()
            for name in self.excluded_columns
        ):
            raise ValueError(
                "Excluded column names cannot be blank."
            )

        if self.target_column in features:
            raise ValueError(
                "Target column cannot be a model feature."
            )

        if self.target_column in excluded:
            raise ValueError(
                "Target column cannot be explicitly excluded."
            )

        if features.intersection(excluded):
            raise ValueError(
                "Excluded columns cannot be model features."
            )

        return self


# ============================================================
# Training run summary
# ============================================================


class TrainingRunSummaryResponse(TrainingResponseBase):
    """Lightweight representation of a training execution."""

    id: UUID

    experiment_id: UUID

    status: TrainingRunStatus

    best_model_name: ModelName | None

    best_cv_score: MetricScore | None

    error_message: str | None = Field(
        max_length=1000,
    )

    created_at: datetime

    started_at: datetime | None

    completed_at: datetime | None

    @model_validator(mode="after")
    def validate_lifecycle(self):
        """Validate timestamps and execution lifecycle."""

        timestamps = (
            self.created_at,
            self.started_at,
            self.completed_at,
        )

        for timestamp in timestamps:
            if (
                timestamp is not None
                and timestamp.utcoffset() is None
            ):
                raise ValueError(
                    "Training run timestamps must "
                    "be timezone-aware."
                )

        if (
            self.started_at is not None
            and self.started_at < self.created_at
        ):
            raise ValueError(
                "Training cannot start before run creation."
            )

        if (
            self.completed_at is not None
            and self.completed_at < self.created_at
        ):
            raise ValueError(
                "Training cannot complete before run creation."
            )

        if (
            self.started_at is not None
            and self.completed_at is not None
            and self.completed_at < self.started_at
        ):
            raise ValueError(
                "Completion time cannot precede start time."
            )

        if self.status == "pending":

            if (
                self.started_at is not None
                or self.completed_at is not None
            ):
                raise ValueError(
                    "Pending runs cannot contain "
                    "execution timestamps."
                )

        elif self.status == "running":

            if (
                self.started_at is None
                or self.completed_at is not None
            ):
                raise ValueError(
                    "Running runs require a start time "
                    "and no completion time."
                )

        elif self.status == "succeeded":

            if (
                self.started_at is None
                or self.completed_at is None
            ):
                raise ValueError(
                    "Successful runs require start "
                    "and completion timestamps."
                )

            if (
                self.best_model_name is None
                or self.best_cv_score is None
            ):
                raise ValueError(
                    "Successful runs require a winning "
                    "model and cross-validation score."
                )

        elif self.status == "failed":

            if self.completed_at is None:
                raise ValueError(
                    "Failed runs require a completion time."
                )

            if (
                self.error_message is None
                or not self.error_message.strip()
            ):
                raise ValueError(
                    "Failed runs require an error message."
                )

        if self.status != "succeeded":

            if (
                self.best_model_name is not None
                or self.best_cv_score is not None
            ):
                raise ValueError(
                    "Only successful runs can contain "
                    "final model results."
                )

        if (
            self.status != "failed"
            and self.error_message is not None
        ):
            raise ValueError(
                "Only failed runs can contain "
                "an error message."
            )

        return self


# ============================================================
# Complete training run response
# ============================================================


class TrainingRunResponse(TrainingRunSummaryResponse):
    """Complete persisted training execution."""

    configuration_snapshot: ExperimentConfig

    dataset_checksum: Checksum

    environment_metadata: dict[str, str]

    selection_result: ModelSelectionResponse | None

    evaluation_result: ClassificationEvaluationResponse | None

    training_metadata: TrainingMetadataResponse | None

    @model_validator(mode="after")
    def validate_complete_result(self):
        """Validate consistency across persisted results."""

        if not self.environment_metadata:
            raise ValueError(
                "Environment metadata cannot be empty."
            )

        if any(
            not key.strip() or not value.strip()
            for key, value in self.environment_metadata.items()
        ):
            raise ValueError(
                "Environment metadata cannot contain "
                "blank keys or values."
            )

        if self.status in ("pending", "running"):

            if self.selection_result is not None:
                raise ValueError(
                    "Active runs cannot contain "
                    "completed model selection results."
                )

        if self.status == "succeeded":

            if (
                self.selection_result is None
                or self.evaluation_result is None
                or self.training_metadata is None
            ):
                raise ValueError(
                    "Successful runs require complete "
                    "selection, evaluation and metadata."
                )

        else:

            if (
                self.evaluation_result is not None
                or self.training_metadata is not None
            ):
                raise ValueError(
                    "Only successful runs can contain "
                    "final evaluation and training metadata."
                )

        config = self.configuration_snapshot

        training_config = config.training

        # Validate model selection against the snapshot.

        if self.selection_result is not None:

            selection = self.selection_result

            if (
                selection.selection_metric
                != training_config.selection_metric
            ):
                raise ValueError(
                    "Selection metric does not match "
                    "the configuration snapshot."
                )

            if (
                selection.n_splits
                != training_config.cross_validation.n_splits
            ):
                raise ValueError(
                    "CV split count does not match "
                    "the configuration snapshot."
                )

            if (
                selection.cv_random_state
                != training_config.cross_validation.random_state
            ):
                raise ValueError(
                    "CV random state does not match "
                    "the configuration snapshot."
                )

            candidate_names = tuple(
                candidate.model_name
                for candidate in selection.candidates
            )

            if candidate_names != training_config.selected_models:
                raise ValueError(
                    "Candidate models do not match "
                    "the configuration snapshot."
                )

            optimization_config = training_config.optimization

            if optimization_config.enabled:

                if not selection.optimization_results:
                    raise ValueError(
                        "Optimized runs require optimization history."
                    )

                for history in selection.optimization_results:

                    parameter_schema = getattr(
                        training_config.hyperparameters,
                        history.model_name,
                    )

                    expected_hyperparameters = (
                        parameter_schema.model_dump(mode="json")
                    )

                    if (
                        history.baseline.hyperparameters
                        != expected_hyperparameters
                    ):
                        raise ValueError(
                            "Baseline hyperparameters do not "
                            "match the configuration snapshot."
                        )

                    if (
                        history.requested_trials
                        != optimization_config.n_trials
                    ):
                        raise ValueError(
                            "Optimization trial budget does not "
                            "match the configuration snapshot."
                        )

                    if (
                        history.timeout_seconds
                        != optimization_config.timeout_seconds
                    ):
                        raise ValueError(
                            "Optimization timeout does not "
                            "match the configuration snapshot."
                        )

                    for trial in history.trials:

                        parameters = trial.result.hyperparameters

                        validated_parameters = type(
                            parameter_schema
                        ).model_validate(parameters)

                        if (
                            validated_parameters.model_dump(mode="json")
                            != parameters
                        ):
                            raise ValueError(
                                "Optimization trial hyperparameters "
                                "must contain a complete configuration."
                            )

            else:

                if selection.optimization_results:
                    raise ValueError(
                        "Standard runs cannot contain "
                        "optimization history."
                    )

                for candidate in selection.candidates:

                    expected_hyperparameters = getattr(
                        training_config.hyperparameters,
                        candidate.model_name,
                    ).model_dump(mode="json")

                    if (
                        candidate.hyperparameters
                        != expected_hyperparameters
                    ):
                        raise ValueError(
                            "Candidate hyperparameters do not "
                            "match the configuration snapshot."
                        )

        # Validate the final successful result.

        if self.status == "succeeded":

            selection = self.selection_result

            evaluation = self.evaluation_result

            metadata = self.training_metadata

            if (
                self.best_model_name
                != selection.best_model_name
            ):
                raise ValueError(
                    "Winning model does not match "
                    "the selection result."
                )

            if not selection.ranked_candidates:
                raise ValueError(
                    "Successful runs require at least "
                    "one ranked candidate."
                )

            best_candidate = selection.ranked_candidates[0]

            if not isclose(
                self.best_cv_score,
                best_candidate.mean_score,
                rel_tol=1e-9,
                abs_tol=1e-9,
            ):
                raise ValueError(
                    "Winning CV score does not match "
                    "the selection result."
                )

            if (
                metadata.best_model_hyperparameters
                != best_candidate.hyperparameters
            ):
                raise ValueError(
                    "Final model hyperparameters do not "
                    "match the winning candidate."
                )

            if metadata.test_size != evaluation.sample_count:
                raise ValueError(
                    "Evaluation sample count does not "
                    "match the holdout dataset size."
                )

            if metadata.class_count != evaluation.class_count:
                raise ValueError(
                    "Evaluation class count does not "
                    "match training metadata."
                )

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

            if not isclose(
                metadata.durations.model_selection_seconds,
                selection.total_duration_seconds,
                rel_tol=1e-9,
                abs_tol=1e-9,
            ):
                raise ValueError(
                    "Model selection duration does not "
                    "match training metadata."
                )

            if (
                evaluation.prediction_duration_seconds
                > metadata.durations.evaluation_seconds
                and not isclose(
                    evaluation.prediction_duration_seconds,
                    metadata.durations.evaluation_seconds,
                    rel_tol=1e-9,
                    abs_tol=1e-9,
                )
            ):
                raise ValueError(
                    "Prediction duration cannot exceed "
                    "the complete evaluation duration."
                )

        return self


# ============================================================
# Paginated training run history
# ============================================================


class TrainingRunListResponse(TrainingResponseBase):
    """Paginated training history for one experiment."""

    experiment_id: UUID

    runs: list[TrainingRunSummaryResponse]

    total: int = Field(ge=0)

    limit: int = Field(ge=1, le=100)

    offset: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_pagination(self):
        """Validate training history consistency."""

        count = len(self.runs)

        if count > self.limit:
            raise ValueError(
                "Returned runs cannot exceed the page limit."
            )

        if count > max(0, self.total - self.offset):
            raise ValueError(
                "Returned runs exceed available records."
            )

        run_ids = [
            run.id
            for run in self.runs
        ]

        if len(run_ids) != len(set(run_ids)):
            raise ValueError(
                "Training run identifiers must be unique."
            )

        if any(
            run.experiment_id != self.experiment_id
            for run in self.runs
        ):
            raise ValueError(
                "All training runs must belong "
                "to the requested experiment."
            )

        return self



