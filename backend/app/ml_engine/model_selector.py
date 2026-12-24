import logging

from dataclasses import dataclass
from time import perf_counter
from typing import Literal, TYPE_CHECKING

import numpy as np
import pandas as pd

from sklearn.metrics import make_scorer
from sklearn.model_selection import (
    StratifiedKFold,
    cross_val_score,
)

from app.schemas.training import (
    ModelName,
    SelectionMetric,
    TrainingConfig,
)

from app.schemas.preprocessing import PreprocessingConfig

from app.ml_engine.data_splitter import FeatureSchema

from app.ml_engine.model_registry import (
    build_estimator,
    get_model_hyperparameters,
)

from app.ml_engine.preprocessing import build_model_pipeline

from app.ml_engine.evaluator import (
    calculate_classification_metrics,
    safe_metric,
)

if TYPE_CHECKING:
    from app.ml_engine.optimizer import ModelOptimizationResult


logger = logging.getLogger(__name__)


MAX_SVM_TRAINING_ROWS = 20_000
MAX_KNN_TRAINING_ROWS = 50_000


class ModelSelectionError(ValueError):
    """Raised when automated model selection cannot be performed."""


CandidateStatus = Literal[
    "success",
    "failed",
    "skipped",
]


@dataclass(frozen=True)
class CandidateResult:
    """Cross-validation result for an individual candidate."""

    model_name: ModelName
    status: CandidateStatus
    selection_metric: SelectionMetric
    hyperparameters: dict
    fold_scores: tuple[float, ...]
    mean_score: float | None
    std_score: float | None
    duration_seconds: float
    error_message: str | None


@dataclass(frozen=True)
class ModelSelectionResult:
    """Complete automated model comparison result."""

    selection_metric: SelectionMetric
    n_splits: int
    cv_random_state: int
    candidates: tuple[CandidateResult, ...]
    ranked_candidates: tuple[CandidateResult, ...]
    best_model_name: ModelName | None
    total_duration_seconds: float
    optimization_results: tuple["ModelOptimizationResult", ...] = ()

    @property
    def successful_count(self) -> int:
        return sum(candidate.status == "success" for candidate in self.candidates)

    @property
    def failed_count(self) -> int:
        return sum(candidate.status == "failed" for candidate in self.candidates)

    @property
    def skipped_count(self) -> int:
        return sum(candidate.status == "skipped" for candidate in self.candidates)

    @property
    def best_candidate(self) -> CandidateResult | None:
        if not self.ranked_candidates:
            return None

        return self.ranked_candidates[0]


def validate_cross_validation(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    config: TrainingConfig,
) -> None:
    """Validate training data and stratified CV feasibility."""

    if not isinstance(X_train, pd.DataFrame):
        raise ModelSelectionError("Training features must be a pandas DataFrame.")

    if not isinstance(y_train, pd.Series):
        raise ModelSelectionError("Training labels must be a pandas Series.")

    if X_train.empty:
        raise ModelSelectionError("Training features cannot be empty.")

    if len(X_train) != len(y_train):
        raise ModelSelectionError(
            "Training features and labels must have equal lengths."
        )

    if not X_train.index.equals(y_train.index):
        raise ModelSelectionError(
            "Training features and labels must have aligned indices."
        )

    if not X_train.index.is_unique:
        raise ModelSelectionError("Training indices must be unique.")

    if y_train.isna().any():
        raise ModelSelectionError("Training labels cannot contain missing values.")

    class_counts = y_train.value_counts()

    class_counts = class_counts[class_counts > 0]

    if len(class_counts) < 2:
        raise ModelSelectionError("Model selection requires at least two classes.")

    n_splits = config.cross_validation.n_splits

    if int(class_counts.min()) < n_splits:
        raise ModelSelectionError(
            "Every training class must contain at least "
            f"{n_splits} samples for stratified cross-validation."
        )


def create_cv_splits(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    config: TrainingConfig,
) -> tuple[tuple[np.ndarray, np.ndarray], ...]:
    """Create reproducible folds shared by all candidates."""

    validate_cross_validation(
        X_train,
        y_train,
        config,
    )

    splitter = StratifiedKFold(
        n_splits=config.cross_validation.n_splits,
        shuffle=True,
        random_state=config.cross_validation.random_state,
    )

    try:
        splits = tuple(
            splitter.split(
                X_train,
                y_train,
            )
        )

    except (ValueError, TypeError) as exc:
        raise ModelSelectionError(
            "Stratified cross-validation splits could not be created."
        ) from exc

    return splits


def validate_candidate_resources(
    model_name: ModelName,
    training_rows: int,
    smallest_fold_size: int,
    config: TrainingConfig,
) -> str | None:
    """Return a reason when a candidate exceeds resource limits."""

    if model_name == "svm":
        if training_rows > MAX_SVM_TRAINING_ROWS:
            return (
                "SVM exceeds the configured training limit "
                f"of {MAX_SVM_TRAINING_ROWS} samples."
            )

    if model_name == "knn":
        if training_rows > MAX_KNN_TRAINING_ROWS:
            return (
                "KNN exceeds the configured training limit "
                f"of {MAX_KNN_TRAINING_ROWS} samples."
            )

        n_neighbors = config.hyperparameters.knn.n_neighbors

        if n_neighbors > smallest_fold_size:
            return (
                f"KNN requires {n_neighbors} neighbours, "
                "but the smallest cross-validation training "
                f"fold contains only {smallest_fold_size} samples."
            )

    return None


def score_predictions(
    y_true,
    y_pred,
    *,
    metric: SelectionMetric,
    class_labels: tuple,
) -> float:
    """Calculate the configured selection metric."""

    metrics = calculate_classification_metrics(
        y_true=y_true,
        y_pred=y_pred,
        class_labels=class_labels,
    )

    return metrics[metric]


def create_selection_scorer(
    metric: SelectionMetric,
    class_labels: tuple,
):
    """Create a scorer consistent with our evaluation engine."""

    return make_scorer(
        score_predictions,
        response_method="predict",
        metric=metric,
        class_labels=class_labels,
    )


def evaluate_candidate(
    model_name: ModelName,
    X_train: pd.DataFrame,
    y_train: pd.Series,
    feature_schema: FeatureSchema,
    preprocessing_config: PreprocessingConfig,
    training_config: TrainingConfig,
    cv_splits: tuple[tuple[np.ndarray, np.ndarray], ...],
) -> CandidateResult:
    """Evaluate one candidate using leakage-safe cross-validation."""

    start_time = perf_counter()

    metric = training_config.selection_metric

    hyperparameters = get_model_hyperparameters(
        model_name,
        training_config,
    )

    smallest_fold_size = min(len(train_indices) for train_indices, _ in cv_splits)

    resource_error = validate_candidate_resources(
        model_name=model_name,
        training_rows=len(X_train),
        smallest_fold_size=smallest_fold_size,
        config=training_config,
    )

    if resource_error is not None:
        return CandidateResult(
            model_name=model_name,
            status="skipped",
            selection_metric=metric,
            hyperparameters=hyperparameters,
            fold_scores=(),
            mean_score=None,
            std_score=None,
            duration_seconds=perf_counter() - start_time,
            error_message=resource_error,
        )

    try:
        estimator = build_estimator(
            model_name,
            training_config,
        )

        pipeline = build_model_pipeline(
            estimator=estimator,
            schema=feature_schema,
            config=preprocessing_config,
        )

        class_labels = tuple(y_train.unique().tolist())

        scorer = create_selection_scorer(
            metric=metric,
            class_labels=class_labels,
        )

        scores = cross_val_score(
            estimator=pipeline,
            X=X_train,
            y=y_train,
            scoring=scorer,
            cv=cv_splits,
            n_jobs=1,
            error_score="raise",
        )

        if scores.shape != (len(cv_splits),):
            raise ModelSelectionError("Unexpected cross-validation score shape.")

        fold_scores = tuple(safe_metric(score) for score in scores)

        mean_score = safe_metric(np.mean(fold_scores))

        std_score = float(
            np.std(
                fold_scores,
                ddof=0,
            )
        )

        if not np.isfinite(std_score):
            raise ModelSelectionError(
                "Cross-validation produced a non-finite deviation."
            )

        return CandidateResult(
            model_name=model_name,
            status="success",
            selection_metric=metric,
            hyperparameters=hyperparameters,
            fold_scores=fold_scores,
            mean_score=mean_score,
            std_score=std_score,
            duration_seconds=perf_counter() - start_time,
            error_message=None,
        )

    except MemoryError:
        # Memory exhaustion must abort the training operation.
        raise

    except Exception as exc:
        # Do not expose raw exceptions or dataset values.
        logger.warning(
            "Candidate %s failed during cross-validation (%s).",
            model_name,
            type(exc).__name__,
        )

        return CandidateResult(
            model_name=model_name,
            status="failed",
            selection_metric=metric,
            hyperparameters=hyperparameters,
            fold_scores=(),
            mean_score=None,
            std_score=None,
            duration_seconds=perf_counter() - start_time,
            error_message=("Model cross-validation failed."),
        )


def rank_candidates(
    candidates: tuple[CandidateResult, ...],
) -> tuple[CandidateResult, ...]:
    """Rank successful candidates deterministically."""

    successful = [
        candidate for candidate in candidates if candidate.status == "success"
    ]

    for candidate in successful:
        if candidate.mean_score is None or candidate.std_score is None:
            raise ModelSelectionError(
                "Successful candidates must contain valid scores."
            )

        if (
            not np.isfinite(candidate.mean_score)
            or not 0.0 <= candidate.mean_score <= 1.0
        ):
            raise ModelSelectionError("Candidate mean score is invalid.")

        if not np.isfinite(candidate.std_score) or candidate.std_score < 0.0:
            raise ModelSelectionError("Candidate standard deviation is invalid.")

    # Python sorting is stable.
    # Equal mean and deviation preserve configuration order.

    ranked = sorted(
        successful,
        key=lambda candidate: (
            -candidate.mean_score,
            candidate.std_score,
        ),
    )

    return tuple(ranked)


def select_best_model(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    feature_schema: FeatureSchema,
    preprocessing_config: PreprocessingConfig,
    training_config: TrainingConfig,
) -> ModelSelectionResult:
    """Compare configured models using training data only."""

    start_time = perf_counter()

    cv_splits = create_cv_splits(
        X_train=X_train,
        y_train=y_train,
        config=training_config,
    )

    candidates = []
    optimization_results = []

    for model_name in training_config.selected_models:

        if training_config.optimization.enabled:
            from app.ml_engine.optimizer import optimize_candidate

            optimization_result = optimize_candidate(
                model_name=model_name,
                X_train=X_train,
                y_train=y_train,
                feature_schema=feature_schema,
                preprocessing_config=preprocessing_config,
                training_config=training_config,
                cv_splits=cv_splits,
            )

            optimization_results.append(optimization_result)

            result = optimization_result.best_candidate

        else:
            result = evaluate_candidate(
                model_name=model_name,
                X_train=X_train,
                y_train=y_train,
                feature_schema=feature_schema,
                preprocessing_config=preprocessing_config,
                training_config=training_config,
                cv_splits=cv_splits,
            )

        candidates.append(result)

    candidate_results = tuple(candidates)

    ranked = rank_candidates(candidate_results)

    best_model_name = ranked[0].model_name if ranked else None

    return ModelSelectionResult(
        selection_metric=training_config.selection_metric,
        n_splits=training_config.cross_validation.n_splits,
        cv_random_state=(training_config.cross_validation.random_state),
        candidates=candidate_results,
        ranked_candidates=ranked,
        best_model_name=best_model_name,
        total_duration_seconds=(perf_counter() - start_time),
        optimization_results=tuple(optimization_results),
    )
