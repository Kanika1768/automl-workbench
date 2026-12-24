"""Bounded hyperparameter optimization for classification models."""

from dataclasses import dataclass
from time import perf_counter
from typing import TYPE_CHECKING

import numpy as np
import optuna
import pandas as pd

from optuna.samplers import TPESampler
from optuna.pruners import NopPruner

if TYPE_CHECKING:
    from app.ml_engine.model_selector import CandidateResult
    from app.ml_engine.data_splitter import FeatureSchema
    from app.schemas.preprocessing import PreprocessingConfig

from optuna.trial import Trial

from app.schemas.training import (
    ModelName,
    SUPPORTED_MODELS,
    TrainingConfig,
)


def suggest_trial_config(
    trial: Trial,
    model_name: ModelName,
    config: TrainingConfig,
    *,
    min_fold_train_size: int,
) -> TrainingConfig:
    """Build a validated training configuration for one trial."""

    if model_name not in SUPPORTED_MODELS:
        raise ValueError(
            f"Unsupported model: {model_name}."
        )

    if model_name not in config.selected_models:
        raise ValueError(
            "The model must be selected for training."
        )

    if (
        type(min_fold_train_size) is not int
        or min_fold_train_size < 1
    ):
        raise ValueError(
            "Minimum fold training size must be "
            "a positive integer."
        )

    parameters = getattr(
        config.hyperparameters,
        model_name,
    ).model_dump()

    if model_name == "logistic_regression":

        parameters.update({
            "C": trial.suggest_float(
                "C",
                0.0001,
                1000.0,
                log=True,
            ),
            "class_weight": trial.suggest_categorical(
                "class_weight",
                [None, "balanced"],
            ),
        })

    elif model_name == "knn":

        parameters.update({
            "n_neighbors": trial.suggest_int(
                "n_neighbors",
                1,
                min(50, min_fold_train_size),
            ),
            "weights": trial.suggest_categorical(
                "weights",
                ["uniform", "distance"],
            ),
            "p": trial.suggest_categorical(
                "p",
                [1, 2],
            ),
        })

    elif model_name in (
        "decision_tree",
        "random_forest",
    ):

        depth_mode = trial.suggest_categorical(
            "depth_mode",
            ["unlimited", "bounded"],
        )

        max_depth = (
            trial.suggest_int("max_depth", 2, 30)
            if depth_mode == "bounded"
            else None
        )

        parameters.update({
            "criterion": trial.suggest_categorical(
                "criterion",
                ["gini", "entropy", "log_loss"],
            ),
            "max_depth": max_depth,
            "min_samples_split": trial.suggest_int(
                "min_samples_split",
                2,
                20,
            ),
            "min_samples_leaf": trial.suggest_int(
                "min_samples_leaf",
                1,
                20,
            ),
            "class_weight": trial.suggest_categorical(
                "class_weight",
                [None, "balanced"],
            ),
        })

        if model_name == "random_forest":

            parameters["n_estimators"] = (
                trial.suggest_int(
                    "n_estimators",
                    50,
                    300,
                    step=50,
                )
            )

    elif model_name == "svm":

        kernel = trial.suggest_categorical(
            "kernel",
            ["linear", "rbf", "poly", "sigmoid"],
        )

        parameters.update({
            "C": trial.suggest_float(
                "C",
                0.0001,
                1000.0,
                log=True,
            ),
            "kernel": kernel,
            "class_weight": trial.suggest_categorical(
                "class_weight",
                [None, "balanced"],
            ),
        })

        if kernel != "linear":

            gamma_mode = trial.suggest_categorical(
                "gamma_mode",
                ["scale", "auto", "numeric"],
            )

            parameters["gamma"] = (
                trial.suggest_float(
                    "gamma",
                    0.000001,
                    10.0,
                    log=True,
                )
                if gamma_mode == "numeric"
                else gamma_mode
            )

        if kernel == "poly":

            parameters["degree"] = trial.suggest_int(
                "degree",
                2,
                5,
            )

    payload = config.model_dump()

    payload["hyperparameters"][model_name] = parameters

    return TrainingConfig.model_validate(payload)


@dataclass(frozen=True)
class OptimizationTrialResult:
    """Cross-validation result for an individual trial."""

    trial_number: int
    result: "CandidateResult"


@dataclass(frozen=True)
class ModelOptimizationResult:
    """Optimization history and selected model configuration."""

    model_name: ModelName
    baseline: "CandidateResult"
    trials: tuple[OptimizationTrialResult, ...]
    best_candidate: "CandidateResult"
    best_trial_number: int | None
    requested_trials: int
    timeout_seconds: int
    duration_seconds: float

    @property
    def completed_trials(self) -> int:
        return sum(
            trial.result.status == "success"
            for trial in self.trials
        )

    @property
    def failed_trials(self) -> int:
        return sum(
            trial.result.status == "failed"
            for trial in self.trials
        )

    @property
    def skipped_trials(self) -> int:
        return sum(
            trial.result.status == "skipped"
            for trial in self.trials
        )


class OptimizationTrialError(Exception):
    """An individual trial could not be evaluated successfully."""


def optimize_candidate(
    model_name: ModelName,
    X_train: pd.DataFrame,
    y_train: pd.Series,
    feature_schema: "FeatureSchema",
    preprocessing_config: "PreprocessingConfig",
    training_config: TrainingConfig,
    cv_splits: tuple[tuple[np.ndarray, np.ndarray], ...],
) -> ModelOptimizationResult:
    """Optimize one algorithm using shared cross-validation folds."""

    from app.ml_engine.model_selector import (
        MAX_KNN_TRAINING_ROWS,
        evaluate_candidate,
        rank_candidates,
    )

    optimization = training_config.optimization

    if not optimization.enabled:
        raise ValueError("Hyperparameter optimization is disabled.")

    if model_name not in training_config.selected_models:
        raise ValueError("The model must be selected for training.")

    if not cv_splits:
        raise ValueError("Cross-validation folds are required.")

    start_time = perf_counter()

    smallest_fold_size = min(
        len(train_indices)
        for train_indices, _ in cv_splits
    )

    def evaluate(config: TrainingConfig):
        return evaluate_candidate(
            model_name=model_name,
            X_train=X_train,
            y_train=y_train,
            feature_schema=feature_schema,
            preprocessing_config=preprocessing_config,
            training_config=config,
            cv_splits=cv_splits,
        )

    baseline = evaluate(training_config)

    trial_results: list[OptimizationTrialResult] = []

    # KNN may recover from an invalid baseline neighborhood size.
    # Other resource-skipped candidates must not consume trials.
    recoverable_knn_skip = (
        model_name == "knn"
        and len(X_train) <= MAX_KNN_TRAINING_ROWS
        and training_config.hyperparameters.knn.n_neighbors
        > smallest_fold_size
    )

    if baseline.status != "skipped" or recoverable_knn_skip:

        study = optuna.create_study(
            direction="maximize",
            sampler=TPESampler(
                seed=training_config.random_state,
                n_startup_trials=5,
            ),
            pruner=NopPruner(),
        )

        def objective(trial: Trial) -> float:

            trial_config = suggest_trial_config(
                trial=trial,
                model_name=model_name,
                config=training_config,
                min_fold_train_size=smallest_fold_size,
            )

            result = evaluate(trial_config)

            trial_results.append(
                OptimizationTrialResult(
                    trial_number=trial.number,
                    result=result,
                )
            )

            if (
                result.status != "success"
                or result.mean_score is None
            ):
                raise OptimizationTrialError(
                    "Trial cross-validation was unsuccessful."
                )

            return result.mean_score

        study.optimize(
            objective,
            n_trials=optimization.n_trials,
            timeout=optimization.timeout_seconds,
            n_jobs=1,
            catch=(OptimizationTrialError,),
            show_progress_bar=False,
        )

    candidates = (
        baseline,
        *(trial.result for trial in trial_results),
    )

    ranked = rank_candidates(candidates)

    best_candidate = ranked[0] if ranked else baseline

    best_trial_number = next(
        (
            trial.trial_number
            for trial in trial_results
            if trial.result is best_candidate
        ),
        None,
    )

    return ModelOptimizationResult(
        model_name=model_name,
        baseline=baseline,
        trials=tuple(trial_results),
        best_candidate=best_candidate,
        best_trial_number=best_trial_number,
        requested_trials=optimization.n_trials,
        timeout_seconds=optimization.timeout_seconds,
        duration_seconds=perf_counter() - start_time,
    )
