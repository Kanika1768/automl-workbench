
import json

from dataclasses import replace
from unittest.mock import Mock

import joblib
import numpy as np
import pandas as pd
import pytest

from sklearn.datasets import (
    load_iris,
    load_breast_cancer,
)

from sklearn.pipeline import Pipeline
from sklearn.utils.validation import check_is_fitted

import app.ml_engine.trainer as trainer_module

from app.schemas.training import ExperimentConfig

from app.ml_engine.data_splitter import (
    DataPreparationError,
    prepare_classification_data,
)

from app.ml_engine.model_selector import (
    ModelSelectionError,
)

from app.ml_engine.trainer import (
    TrainingError,
    NoSuccessfulModelError,
    FinalTrainingError,
    FinalEvaluationError,
    TrainingResult,
    fit_best_pipeline,
    train_classification_model,
)


# ============================================================
# Fixtures and helpers
# ============================================================


def make_config(
    target="Target",
    excluded=(),
    models=("logistic_regression", "decision_tree"),
    metric="f1_macro",
    folds=3,
    test_size=0.2,
    random_state=42,
    preprocessing=None,
    hyperparameters=None,
):
    return ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": target,
                "excluded_columns": excluded,
            },
            "split": {
                "test_size": test_size,
                "random_state": random_state,
            },
            "preprocessing": preprocessing or {},
        },
        training={
            "selected_models": models,
            "selection_metric": metric,
            "random_state": random_state,
            "cross_validation": {
                "n_splits": folds,
                "random_state": random_state,
            },
            "hyperparameters": hyperparameters or {},
        },
    )


@pytest.fixture
def iris_dataframe():
    return load_iris(as_frame=True).frame.rename(
        columns={"target": "Target"}
    )


@pytest.fixture
def binary_dataframe():
    return load_breast_cancer(
        as_frame=True
    ).frame.rename(
        columns={"target": "Target"}
    )


@pytest.fixture
def mixed_dataframe():
    rng = np.random.default_rng(42)

    n = 120

    age = rng.integers(20, 65, size=n)

    salary = rng.integers(
        25000, 120000, size=n
    ).astype(float)

    target = np.where(
        (salary > 70000) | (age > 50),
        "Yes",
        "No",
    )

    dataframe = pd.DataFrame({
        "customer_id": np.arange(n),
        "age": age,
        "salary": salary,
        "department": rng.choice(
            ["IT", "HR", "Finance"],
            size=n,
        ).astype(object),
        "active": rng.choice(
            [True, False],
            size=n,
        ),
        "churn": target,
    })

    dataframe.loc[::10, "salary"] = np.nan
    dataframe.loc[5, "salary"] = np.inf
    dataframe.loc[::15, "department"] = None

    return dataframe


@pytest.fixture
def iris_config():
    return make_config()


@pytest.fixture
def iris_result(iris_dataframe, iris_config):
    return train_classification_model(
        iris_dataframe,
        iris_config,
    )


@pytest.fixture
def prepared_iris(iris_dataframe, iris_config):
    return prepare_classification_data(
        iris_dataframe,
        iris_config.data_preparation,
    )


# ============================================================
# End-to-end training tests
# ============================================================


def test_returns_training_result(iris_result):
    assert isinstance(iris_result, TrainingResult)


def test_returns_fitted_pipeline(iris_result):
    assert isinstance(
        iris_result.fitted_pipeline,
        Pipeline,
    )

    check_is_fitted(iris_result.fitted_pipeline)


def test_complete_pipeline_steps(iris_result):
    assert list(
        iris_result.fitted_pipeline.named_steps
    ) == ["preprocessor", "model"]


def test_multiclass_dataset_dimensions(iris_result):
    assert iris_result.total_size == 150
    assert iris_result.train_size == 120
    assert iris_result.test_size == 30
    assert iris_result.feature_count == 4
    assert iris_result.class_count == 3


def test_binary_classification(binary_dataframe):
    result = train_classification_model(
        binary_dataframe,
        make_config(),
    )

    assert result.total_size == 569
    assert result.train_size == 455
    assert result.test_size == 114
    assert result.feature_count == 30
    assert result.class_count == 2

    assert result.evaluation_result[
        "roc_auc"
    ]["available"] is True


def test_mixed_feature_classification(mixed_dataframe):
    config = make_config(
        target="churn",
        excluded=("customer_id",),
    )

    result = train_classification_model(
        mixed_dataframe,
        config,
    )

    assert result.total_size == 120
    assert result.train_size == 96
    assert result.test_size == 24
    assert result.feature_count == 4

    assert result.feature_schema.numerical_columns == (
        "age",
        "salary",
    )

    assert result.feature_schema.categorical_columns == (
        "department",
    )

    assert result.feature_schema.boolean_columns == (
        "active",
    )

    assert result.excluded_columns == (
        "customer_id",
    )

    assert result.target_column == "churn"


def test_all_five_models(iris_dataframe):
    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            },
        },
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.selection_result.successful_count == 5
    assert result.selection_result.failed_count == 0
    assert result.selection_result.skipped_count == 0


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
        "svm",
    ],
)
def test_single_model_training(
    iris_dataframe,
    model_name,
):
    config = make_config(models=(model_name,))

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.best_model_name == model_name
    assert result.selection_result.successful_count == 1


# ============================================================
# Configuration and model selection tests
# ============================================================


def test_winner_matches_selection_result(iris_result):
    assert (
        iris_result.best_model_name
        == iris_result.selection_result.best_model_name
    )


def test_winner_matches_first_ranked_candidate(iris_result):
    assert (
        iris_result.best_model_name
        == iris_result.selection_result.ranked_candidates[
            0
        ].model_name
    )


def test_best_cv_score_matches_candidate(iris_result):
    assert iris_result.best_cv_score == (
        iris_result.selection_result.best_candidate.mean_score
    )


def test_best_cv_score_range(iris_result):
    assert 0 <= iris_result.best_cv_score <= 1


def test_selected_model_subset(iris_dataframe):
    config = make_config(
        models=("knn", "svm"),
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert tuple(
        candidate.model_name
        for candidate in result.selection_result.candidates
    ) == ("knn", "svm")


@pytest.mark.parametrize(
    "metric",
    [
        "accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
        "balanced_accuracy",
    ],
)
def test_custom_selection_metric(
    iris_dataframe,
    metric,
):
    config = make_config(
        models=("decision_tree",),
        metric=metric,
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.selection_result.selection_metric == metric


@pytest.mark.parametrize("folds", [2, 3, 5])
def test_custom_cv_folds(iris_dataframe, folds):
    config = make_config(
        models=("decision_tree",),
        folds=folds,
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.selection_result.n_splits == folds

    assert len(
        result.selection_result.best_candidate.fold_scores
    ) == folds


@pytest.mark.parametrize(
    "test_size,expected_train,expected_test",
    [
        (0.1, 135, 15),
        (0.2, 120, 30),
        (0.3, 105, 45),
        (0.4, 90, 60),
    ],
)
def test_custom_split_size(
    iris_dataframe,
    test_size,
    expected_train,
    expected_test,
):
    config = make_config(
        models=("decision_tree",),
        test_size=test_size,
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.train_size == expected_train
    assert result.test_size == expected_test


def test_custom_hyperparameters(iris_dataframe):
    config = make_config(
        models=("decision_tree",),
        hyperparameters={
            "decision_tree": {
                "max_depth": 3,
                "min_samples_leaf": 2,
            },
        },
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    estimator = result.fitted_pipeline.named_steps["model"]

    assert estimator.max_depth == 3
    assert estimator.min_samples_leaf == 2

    assert result.best_model_hyperparameters[
        "max_depth"
    ] == 3


def test_config_preserved(iris_result, iris_config):
    assert iris_result.config == iris_config


# ============================================================
# Evaluation tests
# ============================================================


def test_evaluation_uses_test_sample_count(iris_result):
    assert (
        iris_result.evaluation_result["sample_count"]
        == iris_result.test_size
    )


def test_evaluation_class_count(iris_result):
    assert (
        iris_result.evaluation_result["class_count"]
        == iris_result.class_count
    )


def test_all_evaluation_metrics_are_present(iris_result):
    expected = {
        "accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
        "balanced_accuracy",
    }

    assert set(
        iris_result.evaluation_result["metrics"]
    ) == expected


def test_evaluation_metric_ranges(iris_result):
    for value in iris_result.evaluation_result[
        "metrics"
    ].values():
        assert np.isfinite(value)
        assert 0 <= value <= 1


def test_confusion_matrix_total(iris_result):
    matrix = np.asarray(
        iris_result.evaluation_result[
            "confusion_matrix"
        ]["matrix"]
    )

    assert matrix.shape == (3, 3)
    assert matrix.sum() == iris_result.test_size


def test_classification_report_support(iris_result):
    report = iris_result.evaluation_result[
        "classification_report"
    ]

    assert len(report) == iris_result.class_count

    assert sum(
        item["support"] for item in report
    ) == iris_result.test_size


# ============================================================
# Data leakage and orchestration tests
# ============================================================


def test_model_selection_receives_only_training_data(
    iris_dataframe,
    iris_config,
    prepared_iris,
    monkeypatch,
):
    original_selector = trainer_module.select_best_model

    selector = Mock(wraps=original_selector)

    monkeypatch.setattr(
        trainer_module,
        "select_best_model",
        selector,
    )

    train_classification_model(
        iris_dataframe,
        iris_config,
    )

    selector.assert_called_once()

    kwargs = selector.call_args.kwargs

    pd.testing.assert_frame_equal(
        kwargs["X_train"],
        prepared_iris.X_train,
    )

    pd.testing.assert_series_equal(
        kwargs["y_train"],
        prepared_iris.y_train,
    )

    assert set(
        kwargs["X_train"].index
    ).isdisjoint(prepared_iris.X_test.index)


def test_final_fit_receives_only_training_data(
    iris_dataframe,
    iris_config,
    prepared_iris,
    monkeypatch,
):
    original_builder = trainer_module.build_model_pipeline

    recorded_fits = []

    def recording_builder(*args, **kwargs):
        pipeline = original_builder(*args, **kwargs)

        original_fit = pipeline.fit

        def recording_fit(X, y, **fit_kwargs):
            recorded_fits.append(
                (X.copy(), y.copy())
            )

            return original_fit(
                X,
                y,
                **fit_kwargs,
            )

        pipeline.fit = recording_fit

        return pipeline

    monkeypatch.setattr(
        trainer_module,
        "build_model_pipeline",
        recording_builder,
    )

    train_classification_model(
        iris_dataframe,
        iris_config,
    )

    assert len(recorded_fits) == 1

    X, y = recorded_fits[0]

    pd.testing.assert_frame_equal(
        X,
        prepared_iris.X_train,
    )

    pd.testing.assert_series_equal(
        y,
        prepared_iris.y_train,
    )

    assert set(X.index).isdisjoint(
        prepared_iris.X_test.index
    )


def test_evaluation_receives_only_holdout_data(
    iris_dataframe,
    iris_config,
    prepared_iris,
    monkeypatch,
):
    evaluator = Mock(
        wraps=trainer_module.evaluate_classification_model
    )

    monkeypatch.setattr(
        trainer_module,
        "evaluate_classification_model",
        evaluator,
    )

    result = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    evaluator.assert_called_once()

    kwargs = evaluator.call_args.kwargs

    assert kwargs["pipeline"] is result.fitted_pipeline

    pd.testing.assert_frame_equal(
        kwargs["X_test"],
        prepared_iris.X_test,
    )

    pd.testing.assert_series_equal(
        kwargs["y_test"],
        prepared_iris.y_test,
    )


def test_final_scaler_learns_training_statistics(
    iris_result,
    prepared_iris,
):
    preprocessor = iris_result.fitted_pipeline.named_steps[
        "preprocessor"
    ]

    numerical_pipeline = next(
        transformer
        for _, transformer, columns
        in preprocessor.transformers_
        if list(columns) == list(
            prepared_iris.feature_schema.numerical_columns
        )
    )

    scaler = numerical_pipeline.named_steps["scaler"]

    np.testing.assert_allclose(
        scaler.mean_,
        prepared_iris.X_train.mean().to_numpy(),
    )


def test_workflow_execution_order(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    events = []

    functions = [
        "prepare_classification_data",
        "select_best_model",
        "fit_best_pipeline",
        "evaluate_classification_model",
    ]

    def make_wrapper(name, original):
        def wrapper(*args, **kwargs):
            events.append(name)
            return original(*args, **kwargs)

        return wrapper

    for name in functions:
        original = getattr(trainer_module, name)

        monkeypatch.setattr(
            trainer_module,
            name,
            make_wrapper(name, original),
        )

    train_classification_model(
        iris_dataframe,
        iris_config,
    )

    assert events == functions


# ============================================================
# Failure handling tests
# ============================================================


def test_empty_dataset_rejected(iris_config):
    with pytest.raises(DataPreparationError):
        train_classification_model(
            pd.DataFrame(),
            iris_config,
        )


def test_missing_target_rejected(
    iris_dataframe,
    iris_config,
):
    dataframe = iris_dataframe.drop(columns=["Target"])

    with pytest.raises(DataPreparationError):
        train_classification_model(
            dataframe,
            iris_config,
        )


def test_missing_target_values_rejected(
    iris_dataframe,
    iris_config,
):
    iris_dataframe.loc[0, "Target"] = np.nan

    with pytest.raises(DataPreparationError):
        train_classification_model(
            iris_dataframe,
            iris_config,
        )


def test_single_target_class_rejected(
    iris_dataframe,
    iris_config,
):
    iris_dataframe["Target"] = 0

    with pytest.raises(DataPreparationError):
        train_classification_model(
            iris_dataframe,
            iris_config,
        )


def test_invalid_cross_validation_rejected():
    dataframe = pd.DataFrame({
        "feature": np.arange(12),
        "Target": [0] * 6 + [1] * 6,
    })

    config = make_config(
        models=("decision_tree",),
        folds=10,
    )

    with pytest.raises(ModelSelectionError):
        train_classification_model(
            dataframe,
            config,
        )


def test_all_candidates_skipped():
    dataframe = pd.DataFrame({
        "feature": np.arange(20),
        "Target": [0, 1] * 10,
    })

    config = make_config(
        models=("knn",),
        hyperparameters={
            "knn": {
                "n_neighbors": 100,
            },
        },
    )

    with pytest.raises(
        NoSuccessfulModelError
    ) as exc_info:
        train_classification_model(
            dataframe,
            config,
        )

    selection = exc_info.value.selection_result

    assert selection.successful_count == 0
    assert selection.skipped_count == 1
    assert selection.best_model_name is None


def test_all_candidates_fail(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    def failing_estimator(*args, **kwargs):
        raise RuntimeError("Internal candidate failure")

    monkeypatch.setattr(
        "app.ml_engine.model_selector.build_estimator",
        failing_estimator,
    )

    with pytest.raises(
        NoSuccessfulModelError
    ) as exc_info:
        train_classification_model(
            iris_dataframe,
            iris_config,
        )

    selection = exc_info.value.selection_result

    assert selection.failed_count == 2
    assert selection.successful_count == 0

    assert "Internal candidate failure" not in str(
        exc_info.value
    )


def test_partial_candidate_failure(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    from app.ml_engine import model_selector

    original_builder = model_selector.build_estimator

    def selective_failure(model_name, config):
        if model_name == "logistic_regression":
            raise RuntimeError("Candidate failed")

        return original_builder(
            model_name,
            config,
        )

    monkeypatch.setattr(
        model_selector,
        "build_estimator",
        selective_failure,
    )

    result = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    assert result.best_model_name == "decision_tree"
    assert result.selection_result.successful_count == 1
    assert result.selection_result.failed_count == 1


def test_partial_candidate_skip(iris_dataframe):
    config = make_config(
        models=("knn", "decision_tree"),
        hyperparameters={
            "knn": {
                "n_neighbors": 100,
            },
        },
    )

    result = train_classification_model(
        iris_dataframe,
        config,
    )

    assert result.best_model_name == "decision_tree"
    assert result.selection_result.skipped_count == 1


def test_no_evaluation_when_all_candidates_fail(
    iris_dataframe,
    iris_config,
    iris_result,
    monkeypatch,
):
    selection = replace(
        iris_result.selection_result,
        best_model_name=None,
        ranked_candidates=(),
    )

    monkeypatch.setattr(
        trainer_module,
        "select_best_model",
        Mock(return_value=selection),
    )

    evaluator = Mock()

    monkeypatch.setattr(
        trainer_module,
        "evaluate_classification_model",
        evaluator,
    )

    with pytest.raises(NoSuccessfulModelError):
        train_classification_model(
            iris_dataframe,
            iris_config,
        )

    evaluator.assert_not_called()


def test_final_training_failure(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    builder = Mock(
        side_effect=RuntimeError(
            "Internal final training failure"
        )
    )

    monkeypatch.setattr(
        trainer_module,
        "build_estimator",
        builder,
    )

    with pytest.raises(FinalTrainingError) as exc_info:
        train_classification_model(
            iris_dataframe,
            iris_config,
        )

    assert "Internal final training failure" not in str(
        exc_info.value
    )

    builder.assert_called_once()


def test_final_fit_failure(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    pipeline = Mock()

    pipeline.fit.side_effect = RuntimeError(
        "Internal fit failure"
    )

    monkeypatch.setattr(
        trainer_module,
        "build_model_pipeline",
        Mock(return_value=pipeline),
    )

    with pytest.raises(FinalTrainingError):
        train_classification_model(
            iris_dataframe,
            iris_config,
        )


def test_final_evaluation_failure(
    iris_dataframe,
    iris_config,
    monkeypatch,
):
    monkeypatch.setattr(
        trainer_module,
        "evaluate_classification_model",
        Mock(
            side_effect=RuntimeError(
                "Internal evaluation failure"
            )
        ),
    )

    with pytest.raises(FinalEvaluationError) as exc_info:
        train_classification_model(
            iris_dataframe,
            iris_config,
        )

    assert "Internal evaluation failure" not in str(
        exc_info.value
    )


@pytest.mark.parametrize(
    "function_name",
    [
        "build_estimator",
        "evaluate_classification_model",
    ],
)
def test_memory_error_is_not_suppressed(
    iris_dataframe,
    iris_config,
    monkeypatch,
    function_name,
):
    monkeypatch.setattr(
        trainer_module,
        function_name,
        Mock(side_effect=MemoryError()),
    )

    with pytest.raises(MemoryError):
        train_classification_model(
            iris_dataframe,
            iris_config,
        )


def test_inconsistent_selection_rejected(
    prepared_iris,
    iris_result,
    iris_config,
):
    selection = replace(
        iris_result.selection_result,
        ranked_candidates=(),
    )

    with pytest.raises(
        TrainingError,
        match="inconsistent",
    ):
        fit_best_pipeline(
            prepared_iris,
            selection,
            iris_config,
        )


def test_unavailable_best_cv_score(iris_result):
    selection = replace(
        iris_result.selection_result,
        ranked_candidates=(),
    )

    result = replace(
        iris_result,
        selection_result=selection,
    )

    with pytest.raises(TrainingError):
        _ = result.best_cv_score


# ============================================================
# Serialization and prediction tests
# ============================================================


def test_strict_json_serialization(iris_result):
    serialized = json.dumps(
        iris_result.to_dict(),
        allow_nan=False,
    )

    restored = json.loads(serialized)

    assert restored["best_model_name"] == (
        iris_result.best_model_name
    )


def test_metadata_excludes_pipeline(iris_result):
    metadata = iris_result.to_dict()

    assert "fitted_pipeline" not in metadata


def test_metadata_contains_required_fields(iris_result):
    expected = {
        "config",
        "best_model_name",
        "best_model_hyperparameters",
        "feature_schema",
        "target_column",
        "excluded_columns",
        "train_size",
        "test_size",
        "total_size",
        "feature_count",
        "class_count",
        "best_cv_score",
        "selection_result",
        "evaluation_result",
        "durations",
    }

    assert set(iris_result.to_dict()) == expected


def test_metadata_contains_complete_configuration(
    iris_result,
):
    assert iris_result.to_dict()["config"] == (
        iris_result.config.model_dump(mode="json")
    )


def test_training_durations(iris_result):
    durations = iris_result.to_dict()["durations"]

    for duration in durations.values():
        assert np.isfinite(duration)
        assert duration >= 0

    component_total = sum(
        value
        for name, value in durations.items()
        if name != "total_seconds"
    )

    assert durations["total_seconds"] >= (
        component_total - 1e-6
    )


def test_pipeline_serialization(
    iris_result,
    prepared_iris,
    tmp_path,
):
    path = tmp_path / "trained_pipeline.joblib"

    before = iris_result.fitted_pipeline.predict(
        prepared_iris.X_test
    )

    joblib.dump(
        iris_result.fitted_pipeline,
        path,
    )

    restored = joblib.load(path)

    after = restored.predict(
        prepared_iris.X_test
    )

    np.testing.assert_array_equal(
        before,
        after,
    )


def test_raw_prediction_with_unseen_categories(
    mixed_dataframe,
):
    config = make_config(
        target="churn",
        excluded=("customer_id",),
    )

    result = train_classification_model(
        mixed_dataframe,
        config,
    )

    observations = pd.DataFrame({
        "age": [25, 55, 40],
        "salary": [35000, 95000, np.nan],
        "department": ["IT", "Marketing", None],
        "active": [True, False, True],
    })

    predictions = result.fitted_pipeline.predict(
        observations
    )

    assert len(predictions) == 3

    assert set(predictions).issubset(
        {"Yes", "No"}
    )


# ============================================================
# Reproducibility and data integrity tests
# ============================================================


def test_reproducible_model_selection(
    iris_dataframe,
    iris_config,
):
    first = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    second = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    assert first.best_model_name == second.best_model_name

    assert first.best_cv_score == pytest.approx(
        second.best_cv_score
    )

    for a, b in zip(
        first.selection_result.candidates,
        second.selection_result.candidates,
    ):
        assert a.model_name == b.model_name

        np.testing.assert_allclose(
            a.fold_scores,
            b.fold_scores,
        )


def test_reproducible_predictions(
    iris_dataframe,
    iris_config,
    prepared_iris,
):
    first = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    second = train_classification_model(
        iris_dataframe,
        iris_config,
    )

    np.testing.assert_array_equal(
        first.fitted_pipeline.predict(
            prepared_iris.X_test
        ),
        second.fitted_pipeline.predict(
            prepared_iris.X_test
        ),
    )


def test_original_dataframe_is_unchanged(
    iris_dataframe,
    iris_config,
):
    original = iris_dataframe.copy(deep=True)

    train_classification_model(
        iris_dataframe,
        iris_config,
    )

    pd.testing.assert_frame_equal(
        iris_dataframe,
        original,
    )


def test_mixed_dataframe_is_unchanged(
    mixed_dataframe,
):
    original = mixed_dataframe.copy(deep=True)

    train_classification_model(
        mixed_dataframe,
        make_config(
            target="churn",
            excluded=("customer_id",),
        ),
    )

    pd.testing.assert_frame_equal(
        mixed_dataframe,
        original,
    )
