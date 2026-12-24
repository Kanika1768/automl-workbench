
import logging

from dataclasses import asdict, dataclass, field
from time import perf_counter

import pandas as pd

from sklearn.pipeline import Pipeline

from app.schemas.training import (
    ExperimentConfig,
    ModelName,
)

from app.ml_engine.data_splitter import (
    FeatureSchema,
    PreparedData,
    prepare_classification_data,
)

from app.ml_engine.model_registry import (
    build_estimator,
    get_model_hyperparameters,
)

from app.ml_engine.preprocessing import (
    build_model_pipeline,
)

from app.ml_engine.model_selector import (
    ModelSelectionResult,
    select_best_model,
)

from app.ml_engine.evaluator import (
    evaluate_classification_model,
)


logger = logging.getLogger(__name__)


# ============================================================
# Training exceptions
# ============================================================


class TrainingError(RuntimeError):
    """Base exception for training orchestration failures."""


class NoSuccessfulModelError(TrainingError):
    """Raised when no candidate completes cross-validation."""

    def __init__(self, selection_result: ModelSelectionResult):
        self.selection_result = selection_result

        super().__init__(
            "No candidate model completed cross-validation successfully."
        )


class FinalTrainingError(TrainingError):
    """Raised when the selected model cannot be refitted."""


class FinalEvaluationError(TrainingError):
    """Raised when final holdout evaluation fails."""


# ============================================================
# Training result
# ============================================================


@dataclass(frozen=True)
class TrainingResult:
    """Complete result of a classification training experiment."""

    config: ExperimentConfig

    best_model_name: ModelName

    best_model_hyperparameters: dict

    feature_schema: FeatureSchema

    target_column: str

    excluded_columns: tuple[str, ...]

    train_size: int

    test_size: int

    feature_count: int

    class_count: int

    selection_result: ModelSelectionResult

    evaluation_result: dict

    data_preparation_duration_seconds: float

    final_training_duration_seconds: float

    evaluation_duration_seconds: float

    total_duration_seconds: float

    fitted_pipeline: Pipeline = field(
        repr=False,
        compare=False,
    )

    @property
    def total_size(self) -> int:
        """Return the total number of dataset observations."""

        return self.train_size + self.test_size

    @property
    def best_cv_score(self) -> float:
        """Return the winning model's mean CV score."""

        candidate = self.selection_result.best_candidate

        if candidate is None or candidate.mean_score is None:
            raise TrainingError(
                "The winning cross-validation score is unavailable."
            )

        return candidate.mean_score

    def to_dict(self) -> dict:
        """Return experiment metadata without the fitted pipeline."""

        return {
            "config": self.config.model_dump(mode="json"),
            "best_model_name": self.best_model_name,
            "best_model_hyperparameters": (
                self.best_model_hyperparameters.copy()
            ),
            "feature_schema": asdict(self.feature_schema),
            "target_column": self.target_column,
            "excluded_columns": list(self.excluded_columns),
            "train_size": self.train_size,
            "test_size": self.test_size,
            "total_size": self.total_size,
            "feature_count": self.feature_count,
            "class_count": self.class_count,
            "best_cv_score": self.best_cv_score,
            "selection_result": asdict(self.selection_result),
            "evaluation_result": self.evaluation_result,
            "durations": {
                "data_preparation_seconds": (
                    self.data_preparation_duration_seconds
                ),
                "model_selection_seconds": (
                    self.selection_result.total_duration_seconds
                ),
                "final_training_seconds": (
                    self.final_training_duration_seconds
                ),
                "evaluation_seconds": (
                    self.evaluation_duration_seconds
                ),
                "total_seconds": self.total_duration_seconds,
            },
        }


# ============================================================
# Final model training
# ============================================================


def fit_best_pipeline(
    prepared_data: PreparedData,
    selection_result: ModelSelectionResult,
    config: ExperimentConfig,
) -> Pipeline:
    """Refit the winning pipeline using training data only."""

    best_model_name = selection_result.best_model_name

    if best_model_name is None:
        raise NoSuccessfulModelError(selection_result)

    best_candidate = selection_result.best_candidate

    if (
        best_candidate is None
        or best_candidate.status != "success"
        or best_candidate.model_name != best_model_name
        or best_model_name not in config.training.selected_models
    ):
        raise TrainingError(
            "Model selection result is inconsistent."
        )

    try:
        training_config = config.training

        if training_config.optimization.enabled:
            payload = training_config.model_dump()

            payload["hyperparameters"][best_model_name] = (
                best_candidate.hyperparameters
            )

            training_config = type(training_config).model_validate(
                payload
            )

        estimator = build_estimator(
            model_name=best_model_name,
            config=training_config,
        )

        pipeline = build_model_pipeline(
            estimator=estimator,
            schema=prepared_data.feature_schema,
            config=config.data_preparation.preprocessing,
        )

        pipeline.fit(
            prepared_data.X_train,
            prepared_data.y_train,
        )

        return pipeline

    except MemoryError:
        raise

    except Exception as exc:
        logger.warning(
            "Final training failed for model %s (%s).",
            best_model_name,
            type(exc).__name__,
        )

        raise FinalTrainingError(
            "The selected model could not be trained."
        ) from exc


# ============================================================
# Complete automated training workflow
# ============================================================


def train_classification_model(
    dataframe: pd.DataFrame,
    config: ExperimentConfig,
) -> TrainingResult:
    """Execute a complete leakage-safe classification experiment."""

    total_start_time = perf_counter()

    # --------------------------------------------------------
    # Stage 1: Validate and split the dataset
    # --------------------------------------------------------

    preparation_start_time = perf_counter()

    prepared_data = prepare_classification_data(
        dataframe=dataframe,
        config=config.data_preparation,
    )

    preparation_duration = (
        perf_counter() - preparation_start_time
    )

    # --------------------------------------------------------
    # Stage 2: Compare candidate models using training data
    # --------------------------------------------------------

    selection_result = select_best_model(
        X_train=prepared_data.X_train,
        y_train=prepared_data.y_train,
        feature_schema=prepared_data.feature_schema,
        preprocessing_config=(
            config.data_preparation.preprocessing
        ),
        training_config=config.training,
    )

    best_model_name = selection_result.best_model_name

    if best_model_name is None:
        raise NoSuccessfulModelError(selection_result)

    # --------------------------------------------------------
    # Stage 3: Refit the winning pipeline
    # --------------------------------------------------------

    final_training_start_time = perf_counter()

    fitted_pipeline = fit_best_pipeline(
        prepared_data=prepared_data,
        selection_result=selection_result,
        config=config,
    )

    final_training_duration = (
        perf_counter() - final_training_start_time
    )

    # --------------------------------------------------------
    # Stage 4: Evaluate using the untouched holdout partition
    # --------------------------------------------------------

    evaluation_start_time = perf_counter()

    try:
        evaluation_result = evaluate_classification_model(
            pipeline=fitted_pipeline,
            X_test=prepared_data.X_test,
            y_test=prepared_data.y_test,
        )

    except MemoryError:
        raise

    except Exception as exc:
        logger.warning(
            "Final evaluation failed for model %s (%s).",
            best_model_name,
            type(exc).__name__,
        )

        raise FinalEvaluationError(
            "Final holdout evaluation could not be completed."
        ) from exc

    evaluation_duration = (
        perf_counter() - evaluation_start_time
    )

    # --------------------------------------------------------
    # Stage 5: Construct the complete experiment result
    # --------------------------------------------------------

    if config.training.optimization.enabled:
        best_candidate = selection_result.best_candidate

        if best_candidate is None:
            raise TrainingError(
                "The winning model configuration is unavailable."
            )

        best_model_hyperparameters = (
            best_candidate.hyperparameters.copy()
        )

    else:
        best_model_hyperparameters = get_model_hyperparameters(
            model_name=best_model_name,
            config=config.training,
        )

    return TrainingResult(
        config=config,
        best_model_name=best_model_name,
        best_model_hyperparameters=best_model_hyperparameters,
        feature_schema=prepared_data.feature_schema,
        target_column=prepared_data.target_column,
        excluded_columns=prepared_data.excluded_columns,
        train_size=prepared_data.train_size,
        test_size=prepared_data.test_size,
        feature_count=prepared_data.feature_count,
        class_count=prepared_data.class_count,
        selection_result=selection_result,
        evaluation_result=evaluation_result,
        data_preparation_duration_seconds=preparation_duration,
        final_training_duration_seconds=final_training_duration,
        evaluation_duration_seconds=evaluation_duration,
        total_duration_seconds=(
            perf_counter() - total_start_time
        ),
        fitted_pipeline=fitted_pipeline,
    )
