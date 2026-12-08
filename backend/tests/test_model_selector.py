import json

from dataclasses import asdict, replace

import numpy as np
import pandas as pd
import pytest

from sklearn.datasets import load_iris
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    balanced_accuracy_score,
)
from sklearn.model_selection import cross_val_score

from app.schemas.training import (
    ExperimentConfig,
    TrainingConfig,
    SUPPORTED_MODELS,
)

from app.ml_engine.data_splitter import (
    prepare_classification_data,
)

from app.ml_engine.model_registry import (
    build_estimator,
)

from app.ml_engine.preprocessing import (
    build_model_pipeline,
)

from app.ml_engine import model_selector

from app.ml_engine.model_selector import (
    CandidateResult,
    ModelSelectionError,
    validate_cross_validation,
    create_cv_splits,
    validate_candidate_resources,
    score_predictions,
    create_selection_scorer,
    evaluate_candidate,
    rank_candidates,
    select_best_model,
)

# ============================================================
# Fixtures and helpers
# ============================================================


@pytest.fixture(scope="module")
def prepared_iris():
    dataset = load_iris(as_frame=True)

    dataframe = dataset.data.copy()
    dataframe["Target"] = dataset.target

    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            }
        }
    )

    return prepare_classification_data(
        dataframe,
        config.data_preparation,
    )


@pytest.fixture
def training_config():
    return TrainingConfig()


@pytest.fixture(scope="module")
def small_training_data():
    X = pd.DataFrame(
        {
            "Feature": np.arange(20),
        }
    )

    y = pd.Series(
        [0] * 10 + [1] * 10,
        index=X.index,
    )

    return X, y


def run_selection(prepared, config):
    return select_best_model(
        X_train=prepared.X_train,
        y_train=prepared.y_train,
        feature_schema=prepared.feature_schema,
        preprocessing_config=prepared.config.preprocessing,
        training_config=config,
    )


def run_candidate(model_name, prepared, config):
    splits = create_cv_splits(
        prepared.X_train,
        prepared.y_train,
        config,
    )

    return evaluate_candidate(
        model_name=model_name,
        X_train=prepared.X_train,
        y_train=prepared.y_train,
        feature_schema=prepared.feature_schema,
        preprocessing_config=prepared.config.preprocessing,
        training_config=config,
        cv_splits=splits,
    )


def make_candidate(
    model_name="logistic_regression",
    mean=0.90,
    std=0.02,
    status="success",
    duration=1.0,
):
    return CandidateResult(
        model_name=model_name,
        status=status,
        selection_metric="f1_macro",
        hyperparameters={},
        fold_scores=(mean,) if status == "success" else (),
        mean_score=mean if status == "success" else None,
        std_score=std if status == "success" else None,
        duration_seconds=duration,
        error_message=(None if status == "success" else "Candidate unavailable."),
    )


# ============================================================
# 1. Cross-validation input validation
# ============================================================


def test_valid_cross_validation_data(
    small_training_data,
    training_config,
):
    X, y = small_training_data

    assert (
        validate_cross_validation(
            X,
            y,
            training_config,
        )
        is None
    )


@pytest.mark.parametrize(
    "invalid_case",
    [
        "non_dataframe",
        "non_series",
        "empty",
        "length_mismatch",
        "index_mismatch",
        "duplicate_indices",
        "missing_labels",
        "single_class",
        "insufficient_class_samples",
    ],
)
def test_invalid_cross_validation_data(
    invalid_case,
    small_training_data,
    training_config,
):
    X, y = small_training_data

    X = X.copy()
    y = y.copy()

    if invalid_case == "non_dataframe":
        X = X.to_numpy()

    elif invalid_case == "non_series":
        y = y.to_numpy()

    elif invalid_case == "empty":
        X = X.iloc[:0]
        y = y.iloc[:0]

    elif invalid_case == "length_mismatch":
        y = y.iloc[:-1]

    elif invalid_case == "index_mismatch":
        y.index = range(100, 120)

    elif invalid_case == "duplicate_indices":
        X.index = [0] * len(X)
        y.index = X.index

    elif invalid_case == "missing_labels":
        y = y.astype(float)
        y.iloc[0] = np.nan

    elif invalid_case == "single_class":
        y[:] = 0

    elif invalid_case == "insufficient_class_samples":
        y[:] = 0
        y.iloc[:4] = 1

    with pytest.raises(ModelSelectionError):
        validate_cross_validation(
            X,
            y,
            training_config,
        )


# ============================================================
# 2. Cross-validation split verification
# ============================================================


@pytest.mark.parametrize("n_splits", [2, 3, 5, 10])
def test_configurable_fold_counts(
    prepared_iris,
    n_splits,
):
    config = TrainingConfig(
        cross_validation={
            "n_splits": n_splits,
        }
    )

    splits = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        config,
    )

    assert len(splits) == n_splits


def test_fold_indices_do_not_overlap(
    prepared_iris,
    training_config,
):
    splits = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        training_config,
    )

    for train_indices, validation_indices in splits:
        assert not set(train_indices).intersection(validation_indices)

        assert len(train_indices) + len(validation_indices) == prepared_iris.train_size


def test_every_sample_validated_exactly_once(
    prepared_iris,
    training_config,
):
    splits = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        training_config,
    )

    validation_indices = np.concatenate([validation for _, validation in splits])

    assert sorted(validation_indices.tolist()) == list(range(prepared_iris.train_size))


def test_stratification_preserves_classes(
    prepared_iris,
    training_config,
):
    y = prepared_iris.y_train

    splits = create_cv_splits(
        prepared_iris.X_train,
        y,
        training_config,
    )

    expected_classes = set(y.unique())

    for train_indices, validation_indices in splits:
        assert set(y.iloc[train_indices].unique()) == expected_classes

        assert set(y.iloc[validation_indices].unique()) == expected_classes


def test_reproducible_cv_splits(
    prepared_iris,
    training_config,
):
    first = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        training_config,
    )

    second = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        training_config,
    )

    for (train_a, val_a), (train_b, val_b) in zip(
        first,
        second,
    ):
        np.testing.assert_array_equal(train_a, train_b)
        np.testing.assert_array_equal(val_a, val_b)


def test_different_seed_changes_splits(prepared_iris):
    config_a = TrainingConfig(cross_validation={"random_state": 42})

    config_b = TrainingConfig(cross_validation={"random_state": 123})

    first = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        config_a,
    )

    second = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        config_b,
    )

    assert any(
        not np.array_equal(val_a, val_b)
        for (_, val_a), (_, val_b) in zip(
            first,
            second,
        )
    )


# ============================================================
# 3. Resource safeguards
# ============================================================


@pytest.mark.parametrize(
    "model_name,rows,fold_size,should_skip",
    [
        ("svm", 20000, 16000, False),
        ("svm", 20001, 16000, True),
        ("knn", 50000, 40000, False),
        ("knn", 50001, 40000, True),
        ("knn", 10, 5, False),
        ("knn", 10, 4, True),
        ("logistic_regression", 60000, 48000, False),
        ("decision_tree", 60000, 48000, False),
        ("random_forest", 60000, 48000, False),
    ],
)
def test_resource_safeguards(
    model_name,
    rows,
    fold_size,
    should_skip,
    training_config,
):
    reason = validate_candidate_resources(
        model_name=model_name,
        training_rows=rows,
        smallest_fold_size=fold_size,
        config=training_config,
    )

    assert (reason is not None) == should_skip


def test_custom_knn_neighbour_limit():
    config = TrainingConfig(
        hyperparameters={
            "knn": {
                "n_neighbors": 20,
            }
        }
    )

    reason = validate_candidate_resources(
        model_name="knn",
        training_rows=25,
        smallest_fold_size=15,
        config=config,
    )

    assert reason is not None
    assert "20 neighbours" in reason


# ============================================================
# 4. Selection metric correctness
# ============================================================


@pytest.mark.parametrize(
    "metric,expected",
    [
        (
            "accuracy",
            accuracy_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
            ),
        ),
        (
            "precision_macro",
            precision_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
                average="macro",
            ),
        ),
        (
            "recall_macro",
            recall_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
                average="macro",
            ),
        ),
        (
            "f1_macro",
            f1_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
                average="macro",
            ),
        ),
        (
            "f1_weighted",
            f1_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
                average="weighted",
            ),
        ),
        (
            "balanced_accuracy",
            balanced_accuracy_score(
                [0, 0, 1, 1],
                [0, 1, 1, 1],
            ),
        ),
    ],
)
def test_selection_metric_matches_sklearn(
    metric,
    expected,
):
    score = score_predictions(
        [0, 0, 1, 1],
        [0, 1, 1, 1],
        metric=metric,
        class_labels=(0, 1),
    )

    assert score == pytest.approx(expected)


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
def test_scorer_works_with_cross_validation(
    prepared_iris,
    metric,
):
    config = TrainingConfig(
        selected_models=("logistic_regression",),
        selection_metric=metric,
    )

    candidate = run_candidate(
        "logistic_regression",
        prepared_iris,
        config,
    )

    assert candidate.status == "success"
    assert len(candidate.fold_scores) == 5
    assert 0 <= candidate.mean_score <= 1


# ============================================================
# 5. Individual candidate evaluation
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_MODELS,
)
def test_all_supported_candidates(
    model_name,
    prepared_iris,
    training_config,
):
    result = run_candidate(
        model_name,
        prepared_iris,
        training_config,
    )

    assert result.model_name == model_name
    assert result.status == "success"
    assert result.error_message is None

    assert len(result.fold_scores) == 5

    assert all(0 <= score <= 1 for score in result.fold_scores)

    assert result.mean_score == pytest.approx(np.mean(result.fold_scores))

    assert result.std_score == pytest.approx(np.std(result.fold_scores, ddof=0))

    assert np.isfinite(result.duration_seconds)
    assert result.duration_seconds >= 0


def test_candidate_matches_independent_cv(
    prepared_iris,
    training_config,
):
    estimator = build_estimator(
        "logistic_regression",
        training_config,
    )

    pipeline = build_model_pipeline(
        estimator=estimator,
        schema=prepared_iris.feature_schema,
        config=prepared_iris.config.preprocessing,
    )

    splits = create_cv_splits(
        prepared_iris.X_train,
        prepared_iris.y_train,
        training_config,
    )

    expected = cross_val_score(
        pipeline,
        prepared_iris.X_train,
        prepared_iris.y_train,
        scoring="f1_macro",
        cv=splits,
        n_jobs=1,
        error_score="raise",
    )

    actual = run_candidate(
        "logistic_regression",
        prepared_iris,
        training_config,
    )

    assert actual.fold_scores == pytest.approx(expected.tolist())


def test_candidate_records_hyperparameters(
    prepared_iris,
):
    config = TrainingConfig(
        hyperparameters={
            "knn": {
                "n_neighbors": 3,
                "weights": "distance",
            }
        }
    )

    candidate = run_candidate(
        "knn",
        prepared_iris,
        config,
    )

    assert candidate.status == "success"
    assert candidate.hyperparameters["n_neighbors"] == 3
    assert candidate.hyperparameters["weights"] == "distance"


def test_candidate_failure_is_sanitized(
    prepared_iris,
    training_config,
    monkeypatch,
):
    def failing_cv(*args, **kwargs):
        raise RuntimeError("Sensitive internal error")

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        failing_cv,
    )

    candidate = run_candidate(
        "logistic_regression",
        prepared_iris,
        training_config,
    )

    assert candidate.status == "failed"
    assert candidate.fold_scores == ()
    assert candidate.mean_score is None
    assert candidate.std_score is None

    assert candidate.error_message == ("Model cross-validation failed.")

    assert "Sensitive" not in candidate.error_message


def test_memory_error_is_not_suppressed(
    prepared_iris,
    training_config,
    monkeypatch,
):
    def failing_cv(*args, **kwargs):
        raise MemoryError("Memory exhausted")

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        failing_cv,
    )

    with pytest.raises(MemoryError):
        run_candidate(
            "logistic_regression",
            prepared_iris,
            training_config,
        )


@pytest.mark.parametrize(
    "scores",
    [
        np.array([0.8, 0.9]),
        np.array([np.nan] * 5),
        np.array([np.inf] * 5),
        np.array([-0.1] * 5),
        np.array([1.1] * 5),
    ],
)
def test_invalid_cv_scores_fail_candidate(
    scores,
    prepared_iris,
    training_config,
    monkeypatch,
):
    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        lambda *args, **kwargs: scores,
    )

    candidate = run_candidate(
        "logistic_regression",
        prepared_iris,
        training_config,
    )

    assert candidate.status == "failed"
    assert candidate.mean_score is None
    assert candidate.fold_scores == ()


def test_skipped_candidate_is_not_trained(
    prepared_iris,
    training_config,
    monkeypatch,
):
    monkeypatch.setattr(
        model_selector,
        "MAX_SVM_TRAINING_ROWS",
        10,
    )

    def unexpected_cv(*args, **kwargs):
        pytest.fail("Skipped candidate must not be trained.")

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        unexpected_cv,
    )

    candidate = run_candidate(
        "svm",
        prepared_iris,
        training_config,
    )

    assert candidate.status == "skipped"
    assert candidate.fold_scores == ()
    assert candidate.mean_score is None
    assert candidate.error_message is not None


# ============================================================
# 6. Deterministic candidate ranking
# ============================================================


def test_rank_by_highest_mean_score():
    candidates = (
        make_candidate("knn", mean=0.80),
        make_candidate("svm", mean=0.95),
        make_candidate("decision_tree", mean=0.90),
    )

    ranked = rank_candidates(candidates)

    assert [candidate.model_name for candidate in ranked] == [
        "svm",
        "decision_tree",
        "knn",
    ]


def test_lower_deviation_breaks_mean_tie():
    candidates = (
        make_candidate("knn", mean=0.90, std=0.05),
        make_candidate("svm", mean=0.90, std=0.01),
    )

    ranked = rank_candidates(candidates)

    assert ranked[0].model_name == "svm"


def test_configuration_order_breaks_complete_tie():
    candidates = (
        make_candidate("knn"),
        make_candidate("svm"),
        make_candidate("logistic_regression"),
    )

    assert rank_candidates(candidates) == candidates


def test_duration_does_not_determine_ranking():
    candidates = (
        make_candidate(
            "svm",
            mean=0.90,
            duration=100.0,
        ),
        make_candidate(
            "knn",
            mean=0.90,
            duration=0.01,
        ),
    )

    assert rank_candidates(candidates)[0].model_name == "svm"


def test_failed_and_skipped_candidates_excluded():
    candidates = (
        make_candidate("knn", status="failed"),
        make_candidate("svm", status="skipped"),
        make_candidate("decision_tree"),
    )

    ranked = rank_candidates(candidates)

    assert len(ranked) == 1
    assert ranked[0].model_name == "decision_tree"


def test_no_successful_candidates():
    candidates = (
        make_candidate("knn", status="failed"),
        make_candidate("svm", status="skipped"),
    )

    assert rank_candidates(candidates) == ()


def test_empty_candidate_collection():
    assert rank_candidates(()) == ()


@pytest.mark.parametrize(
    "mean,std",
    [
        (None, 0.01),
        (0.90, None),
        (np.nan, 0.01),
        (np.inf, 0.01),
        (-0.1, 0.01),
        (1.1, 0.01),
        (0.90, -0.01),
        (0.90, np.nan),
        (0.90, np.inf),
    ],
)
def test_invalid_successful_candidate_scores(
    mean,
    std,
):
    candidate = replace(
        make_candidate(),
        mean_score=mean,
        std_score=std,
    )

    with pytest.raises(ModelSelectionError):
        rank_candidates((candidate,))


# ============================================================
# 7. Complete model selection workflow
# ============================================================


def test_complete_model_selection(
    prepared_iris,
    training_config,
):
    result = run_selection(
        prepared_iris,
        training_config,
    )

    assert result.successful_count == 5
    assert result.failed_count == 0
    assert result.skipped_count == 0

    assert len(result.candidates) == 5
    assert len(result.ranked_candidates) == 5

    assert result.best_model_name in SUPPORTED_MODELS

    assert result.best_candidate == (result.ranked_candidates[0])

    assert result.best_model_name == (result.best_candidate.model_name)

    assert result.selection_metric == "f1_macro"
    assert result.n_splits == 5
    assert result.cv_random_state == 42

    assert np.isfinite(result.total_duration_seconds)
    assert result.total_duration_seconds >= 0


def test_selected_model_subset(prepared_iris):
    config = TrainingConfig(
        selected_models=(
            "decision_tree",
            "logistic_regression",
        )
    )

    result = run_selection(
        prepared_iris,
        config,
    )

    assert [candidate.model_name for candidate in result.candidates] == [
        "decision_tree",
        "logistic_regression",
    ]

    assert result.successful_count == 2


def test_single_selected_model(prepared_iris):
    config = TrainingConfig(selected_models=("knn",))

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.successful_count == 1
    assert result.best_model_name == "knn"


def test_model_selection_is_reproducible(
    prepared_iris,
):
    config = TrainingConfig(
        selected_models=(
            "logistic_regression",
            "decision_tree",
            "random_forest",
        )
    )

    first = run_selection(
        prepared_iris,
        config,
    )

    second = run_selection(
        prepared_iris,
        config,
    )

    assert first.best_model_name == second.best_model_name

    for candidate_a, candidate_b in zip(
        first.candidates,
        second.candidates,
    ):
        assert candidate_a.model_name == candidate_b.model_name

        assert candidate_a.fold_scores == pytest.approx(candidate_b.fold_scores)

        assert candidate_a.mean_score == pytest.approx(candidate_b.mean_score)


def test_individual_failure_does_not_abort_selection(
    prepared_iris,
    monkeypatch,
):
    original_builder = model_selector.build_estimator

    def selective_failure(model_name, config):
        if model_name == "svm":
            raise RuntimeError("Candidate failed")

        return original_builder(model_name, config)

    monkeypatch.setattr(
        model_selector,
        "build_estimator",
        selective_failure,
    )

    config = TrainingConfig(
        selected_models=(
            "svm",
            "logistic_regression",
        )
    )

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.failed_count == 1
    assert result.successful_count == 1
    assert result.best_model_name == "logistic_regression"


def test_all_candidates_fail(
    prepared_iris,
    training_config,
    monkeypatch,
):
    def failing_cv(*args, **kwargs):
        raise RuntimeError("Training failed")

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        failing_cv,
    )

    result = run_selection(
        prepared_iris,
        training_config,
    )

    assert result.failed_count == 5
    assert result.successful_count == 0
    assert result.ranked_candidates == ()
    assert result.best_model_name is None
    assert result.best_candidate is None


def test_all_candidates_skipped(
    prepared_iris,
    monkeypatch,
):
    monkeypatch.setattr(
        model_selector,
        "MAX_SVM_TRAINING_ROWS",
        1,
    )

    monkeypatch.setattr(
        model_selector,
        "MAX_KNN_TRAINING_ROWS",
        1,
    )

    config = TrainingConfig(selected_models=("svm", "knn"))

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.skipped_count == 2
    assert result.successful_count == 0
    assert result.best_model_name is None


def test_mixed_success_and_skipped_candidates(
    prepared_iris,
    monkeypatch,
):
    monkeypatch.setattr(
        model_selector,
        "MAX_SVM_TRAINING_ROWS",
        1,
    )

    config = TrainingConfig(
        selected_models=(
            "svm",
            "logistic_regression",
        )
    )

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.skipped_count == 1
    assert result.successful_count == 1
    assert result.best_model_name == "logistic_regression"


def test_selection_does_not_modify_input_data(
    prepared_iris,
):
    original_X = prepared_iris.X_train.copy(deep=True)
    original_y = prepared_iris.y_train.copy(deep=True)

    config = TrainingConfig(selected_models=("logistic_regression",))

    run_selection(
        prepared_iris,
        config,
    )

    pd.testing.assert_frame_equal(
        prepared_iris.X_train,
        original_X,
    )

    pd.testing.assert_series_equal(
        prepared_iris.y_train,
        original_y,
    )


def test_selection_results_are_json_serializable(
    prepared_iris,
):
    config = TrainingConfig(selected_models=("logistic_regression",))

    result = run_selection(
        prepared_iris,
        config,
    )

    serialized = json.dumps(
        asdict(result),
        allow_nan=False,
    )

    decoded = json.loads(serialized)

    assert decoded["best_model_name"] == ("logistic_regression")


def test_all_candidates_receive_identical_cv_splits(
    prepared_iris,
    monkeypatch,
):
    received_splits = []

    def fake_cv(*args, **kwargs):
        received_splits.append(kwargs["cv"])

        return np.array([0.8, 0.9, 0.85, 0.9, 0.8])

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        fake_cv,
    )

    config = TrainingConfig()

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.successful_count == 5
    assert len(received_splits) == 5

    assert all(splits is received_splits[0] for splits in received_splits)


def test_cross_validation_receives_complete_pipeline(
    prepared_iris,
    monkeypatch,
):
    original_cv = model_selector.cross_val_score

    def inspect_pipeline(*args, **kwargs):
        pipeline = kwargs["estimator"]

        assert list(pipeline.named_steps) == [
            "preprocessor",
            "model",
        ]

        assert kwargs["n_jobs"] == 1
        assert kwargs["error_score"] == "raise"

        assert kwargs["X"] is prepared_iris.X_train
        assert kwargs["y"] is prepared_iris.y_train

        return original_cv(*args, **kwargs)

    monkeypatch.setattr(
        model_selector,
        "cross_val_score",
        inspect_pipeline,
    )

    config = TrainingConfig(selected_models=("logistic_regression",))

    result = run_selection(
        prepared_iris,
        config,
    )

    assert result.successful_count == 1
