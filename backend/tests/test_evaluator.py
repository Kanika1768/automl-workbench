import json

import numpy as np
import pandas as pd
import pytest

from sklearn.datasets import (
    load_iris,
    load_breast_cancer,
)

from sklearn.metrics import roc_auc_score

from app.schemas.training import (
    SUPPORTED_MODELS,
    ExperimentConfig,
)

from app.ml_engine.data_splitter import (
    prepare_classification_data,
)

from app.ml_engine.preprocessing import (
    build_model_pipeline,
)

from app.ml_engine.model_registry import (
    build_estimator,
)

from app.ml_engine.evaluator import (
    EvaluationError,
    normalize_class_label,
    safe_metric,
    validate_classification_inputs,
    calculate_classification_metrics,
    calculate_confusion_matrix,
    calculate_classification_report,
    calculate_roc_auc,
    evaluate_classification_model,
)

# Fixtures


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

    prepared = prepare_classification_data(
        dataframe,
        config.data_preparation,
    )

    return prepared, config


@pytest.fixture(scope="module")
def prepared_binary():
    dataset = load_breast_cancer(as_frame=True)

    dataframe = dataset.data.copy()
    dataframe["Target"] = dataset.target

    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            }
        }
    )

    prepared = prepare_classification_data(
        dataframe,
        config.data_preparation,
    )

    return prepared, config


def create_pipeline(
    model_name,
    prepared,
    config,
):
    estimator = build_estimator(
        model_name,
        config.training,
    )

    return build_model_pipeline(
        estimator=estimator,
        schema=prepared.feature_schema,
        config=config.data_preparation.preprocessing,
    )


@pytest.fixture(scope="module")
def fitted_iris_pipeline(prepared_iris):
    prepared, config = prepared_iris

    pipeline = create_pipeline(
        "logistic_regression",
        prepared,
        config,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    return pipeline


# Class label normalization


@pytest.mark.parametrize(
    "value, expected, expected_type",
    [
        (np.int64(1), 1, int),
        (np.int32(2), 2, int),
        (np.float64(1.0), 1.0, float),
        (np.bool_(True), True, bool),
        (np.str_("class_a"), "class_a", str),
        ("Setosa", "Setosa", str),
        (False, False, bool),
    ],
)
def test_normalize_class_label(
    value,
    expected,
    expected_type,
):
    result = normalize_class_label(value)

    assert result == expected
    assert type(result) is expected_type


@pytest.mark.parametrize(
    "value",
    [
        None,
        np.nan,
        np.inf,
        -np.inf,
        [],
        {},
        complex(1, 2),
    ],
)
def test_invalid_class_label(value):
    with pytest.raises(EvaluationError):
        normalize_class_label(value)


# Metric validation


@pytest.mark.parametrize(
    "value",
    [0, 0.5, 1, np.float64(0.75)],
)
def test_valid_metric(value):
    result = safe_metric(value)

    assert isinstance(result, float)
    assert result == value


@pytest.mark.parametrize(
    "value",
    [-0.1, 1.1, np.nan, np.inf, -np.inf],
)
def test_invalid_metric(value):
    with pytest.raises(EvaluationError):
        safe_metric(value)


# Classification input validation


@pytest.mark.parametrize(
    "actual, predicted, labels",
    [
        ([], [], [0, 1]),
        ([0, 1], [0], [0, 1]),
        ([[0], [1]], [0, 1], [0, 1]),
        ([0, 1], [[0], [1]], [0, 1]),
        ([0, 1], [0, 1], [[0], [1]]),
        ([0], [0], [0]),
        ([0, 1], [0, 1], [0, 1, 1]),
        ([0, 2], [0, 1], [0, 1]),
        ([0, 1], [0, 2], [0, 1]),
        ([0, None], [0, 1], [0, 1]),
        ([0, 1], [0, np.nan], [0, 1]),
        ([0, 1], [0, 1], [0, 1, np.nan]),
        ([0, np.inf], [0, 1], [0, 1]),
        ([0, 1], [0, -np.inf], [0, 1]),
        ([0, 1], [0, 1], [0, np.inf]),
        ([0, "1"], [0, "1"], [0, "1"]),
    ],
)
def test_invalid_classification_inputs(
    actual,
    predicted,
    labels,
):
    with pytest.raises(EvaluationError):
        validate_classification_inputs(
            actual,
            predicted,
            labels,
        )


@pytest.mark.parametrize(
    "labels",
    [
        [0, 1],
        ["negative", "positive"],
        [False, True],
        [0.0, 1.0],
    ],
)
def test_supported_class_label_types(labels):
    actual = labels * 2
    predicted = labels * 2

    result = calculate_classification_metrics(
        actual,
        predicted,
        labels,
    )

    assert result["accuracy"] == 1.0


# Aggregate classification metrics


def test_known_classification_metrics():
    actual = [0, 0, 0, 1, 1, 1]
    predicted = [0, 0, 1, 0, 1, 1]

    metrics = calculate_classification_metrics(
        actual,
        predicted,
        [0, 1],
    )

    assert len(metrics) == 6

    for value in metrics.values():
        assert value == pytest.approx(2 / 3)


def test_perfect_classification():
    actual = [0, 0, 1, 1, 2, 2]

    metrics = calculate_classification_metrics(
        actual,
        actual,
        [0, 1, 2],
    )

    assert all(value == pytest.approx(1.0) for value in metrics.values())


def test_completely_incorrect_classification():
    metrics = calculate_classification_metrics(
        [0, 0, 1, 1],
        [1, 1, 0, 0],
        [0, 1],
    )

    assert all(value == 0.0 for value in metrics.values())


def test_imbalanced_classification():
    actual = [0] * 90 + [1] * 10
    predicted = [0] * 100

    metrics = calculate_classification_metrics(
        actual,
        predicted,
        [0, 1],
    )

    assert metrics["accuracy"] == pytest.approx(0.9)

    assert metrics["balanced_accuracy"] == (pytest.approx(0.5))

    assert metrics["recall_macro"] == (pytest.approx(0.5))

    assert metrics["precision_macro"] == (pytest.approx(0.45))

    assert metrics["f1_macro"] == (pytest.approx(9 / 19))


def test_missing_evaluation_class():
    metrics = calculate_classification_metrics(
        [0, 0, 0],
        [0, 0, 0],
        [0, 1],
    )

    assert metrics["accuracy"] == 1.0
    assert metrics["balanced_accuracy"] == 1.0
    assert metrics["recall_macro"] == 0.5
    assert metrics["f1_macro"] == 0.5


# Confusion matrix


def test_known_confusion_matrix():
    result = calculate_confusion_matrix(
        [0, 0, 0, 1, 1, 1],
        [0, 0, 1, 0, 1, 1],
        [0, 1],
    )

    assert result == {
        "labels": [0, 1],
        "matrix": [[2, 1], [1, 2]],
    }


def test_confusion_matrix_class_order():
    result = calculate_confusion_matrix(
        [0, 0, 1],
        [0, 1, 1],
        [1, 0],
    )

    assert result["labels"] == [1, 0]

    assert result["matrix"] == [
        [1, 0],
        [1, 1],
    ]


def test_multiclass_confusion_matrix():
    result = calculate_confusion_matrix(
        [0, 1, 2, 2],
        [0, 2, 1, 2],
        [0, 1, 2],
    )

    assert result["matrix"] == [
        [1, 0, 0],
        [0, 0, 1],
        [0, 1, 1],
    ]


def test_missing_class_confusion_matrix():
    result = calculate_confusion_matrix(
        [0, 0],
        [0, 0],
        [0, 1],
    )

    assert result["matrix"] == [
        [2, 0],
        [0, 0],
    ]


# Per-class classification report


def test_known_classification_report():
    report = calculate_classification_report(
        [0, 0, 0, 1, 1, 1],
        [0, 0, 1, 0, 1, 1],
        [0, 1],
    )

    assert len(report) == 2

    for row in report:
        assert row["precision"] == pytest.approx(2 / 3)
        assert row["recall"] == pytest.approx(2 / 3)
        assert row["f1_score"] == pytest.approx(2 / 3)
        assert row["support"] == 3


def test_report_preserves_class_order():
    report = calculate_classification_report(
        [0, 1, 2],
        [0, 1, 2],
        [2, 0, 1],
    )

    assert [row["label"] for row in report] == [2, 0, 1]


def test_report_missing_class():
    report = calculate_classification_report(
        [0, 0],
        [0, 0],
        [0, 1],
    )

    assert report[1] == {
        "label": 1,
        "precision": 0.0,
        "recall": 0.0,
        "f1_score": 0.0,
        "support": 0,
    }


def test_report_reserved_class_names():
    labels = [
        "accuracy",
        "macro avg",
        "weighted avg",
    ]

    report = calculate_classification_report(
        labels,
        labels,
        labels,
    )

    assert len(report) == 3

    assert [row["label"] for row in report] == labels


# ROC-AUC


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_MODELS,
)
def test_binary_roc_auc(
    model_name,
    prepared_binary,
):
    prepared, config = prepared_binary

    pipeline = create_pipeline(
        model_name,
        prepared,
        config,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    result = calculate_roc_auc(
        pipeline,
        prepared.X_test,
        prepared.y_test,
        pipeline.classes_,
    )

    assert result["available"] is True
    assert 0 <= result["score"] <= 1
    assert result["reason"] is None

    binary_target = (prepared.y_test == pipeline.classes_[1]).astype(int)

    if model_name == "svm":
        expected_scores = pipeline.decision_function(prepared.X_test)

        assert result["method"] == ("binary_decision_function")

    else:
        expected_scores = pipeline.predict_proba(prepared.X_test)[:, 1]

        assert result["method"] == "binary_probability"

    expected_auc = roc_auc_score(
        binary_target,
        expected_scores,
    )

    assert result["score"] == pytest.approx(expected_auc)


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
    ],
)
def test_multiclass_probability_roc_auc(
    model_name,
    prepared_iris,
):
    prepared, config = prepared_iris

    pipeline = create_pipeline(
        model_name,
        prepared,
        config,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    result = calculate_roc_auc(
        pipeline,
        prepared.X_test,
        prepared.y_test,
        pipeline.classes_,
    )

    probabilities = pipeline.predict_proba(prepared.X_test)

    expected_auc = roc_auc_score(
        prepared.y_test,
        probabilities,
        labels=pipeline.classes_,
        multi_class="ovr",
        average="macro",
    )

    assert result["available"] is True

    assert result["method"] == ("multiclass_ovr_macro_probability")

    assert result["score"] == pytest.approx(expected_auc)


def test_multiclass_svm_roc_auc_unavailable(
    prepared_iris,
):
    prepared, config = prepared_iris

    pipeline = create_pipeline(
        "svm",
        prepared,
        config,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    result = calculate_roc_auc(
        pipeline,
        prepared.X_test,
        prepared.y_test,
        pipeline.classes_,
    )

    assert result["available"] is False
    assert result["score"] is None
    assert result["method"] is None
    assert result["reason"]


def test_roc_auc_missing_class(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    mask = prepared.y_test != 2

    result = calculate_roc_auc(
        fitted_iris_pipeline,
        prepared.X_test.loc[mask],
        prepared.y_test.loc[mask],
        fitted_iris_pipeline.classes_,
    )

    assert result["available"] is False
    assert result["score"] is None
    assert result["reason"]


def test_roc_auc_rejects_incorrect_class_order(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(
        EvaluationError,
        match="class ordering",
    ):
        calculate_roc_auc(
            fitted_iris_pipeline,
            prepared.X_test,
            prepared.y_test,
            fitted_iris_pipeline.classes_[::-1],
        )


def test_roc_auc_feature_length_mismatch(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(EvaluationError):
        calculate_roc_auc(
            fitted_iris_pipeline,
            prepared.X_test.iloc[:-1],
            prepared.y_test,
            fitted_iris_pipeline.classes_,
        )


# Invalid model score outputs


class ProbabilityModel:
    classes_ = np.array([0, 1])

    def __init__(self, probabilities):
        self.probabilities = probabilities

    def predict_proba(self, X):
        return self.probabilities


@pytest.mark.parametrize(
    "probabilities",
    [
        [[0.5, 0.5]],
        [[0.5], [0.5]],
        [[np.nan, 0.5], [0.5, 0.5]],
        [[np.inf, 0.5], [0.5, 0.5]],
        [[-0.1, 1.1], [0.5, 0.5]],
        [[0.4, 0.4], [0.5, 0.5]],
    ],
)
def test_invalid_probability_outputs(
    probabilities,
):
    model = ProbabilityModel(probabilities)

    X = pd.DataFrame({"feature": [1, 2]})

    with pytest.raises(EvaluationError):
        calculate_roc_auc(
            model,
            X,
            [0, 1],
            [0, 1],
        )


class DecisionScoreModel:
    classes_ = np.array([0, 1])

    def __init__(self, scores):
        self.scores = scores

    def decision_function(self, X):
        return self.scores


@pytest.mark.parametrize(
    "scores",
    [
        [0.5],
        [[0.1], [0.2]],
        [np.nan, 0.5],
        [np.inf, 0.5],
    ],
)
def test_invalid_decision_scores(scores):
    model = DecisionScoreModel(scores)

    X = pd.DataFrame({"feature": [1, 2]})

    with pytest.raises(EvaluationError):
        calculate_roc_auc(
            model,
            X,
            [0, 1],
            [0, 1],
        )


# End-to-end evaluation


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_MODELS,
)
def test_complete_model_evaluation(
    model_name,
    prepared_iris,
):
    prepared, config = prepared_iris

    pipeline = create_pipeline(
        model_name,
        prepared,
        config,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    result = evaluate_classification_model(
        pipeline,
        prepared.X_test,
        prepared.y_test,
    )

    assert result["sample_count"] == prepared.test_size

    assert result["class_count"] == (prepared.class_count)

    assert result["prediction_duration_seconds"] >= 0

    matrix = np.asarray(result["confusion_matrix"]["matrix"])

    assert matrix.shape == (3, 3)
    assert matrix.sum() == prepared.test_size

    assert result["metrics"]["accuracy"] == (
        pytest.approx(np.trace(matrix) / matrix.sum())
    )

    report = result["classification_report"]

    assert sum(row["support"] for row in report) == prepared.test_size

    assert [row["label"] for row in report] == result["confusion_matrix"]["labels"]

    assert [row["support"] for row in report] == matrix.sum(axis=1).tolist()

    for value in result["metrics"].values():
        assert 0 <= value <= 1

    serialized = json.dumps(
        result,
        allow_nan=False,
    )

    assert json.loads(serialized) == result


def test_unfitted_pipeline_rejected(
    prepared_iris,
):
    prepared, config = prepared_iris

    pipeline = create_pipeline(
        "logistic_regression",
        prepared,
        config,
    )

    with pytest.raises(EvaluationError):
        evaluate_classification_model(
            pipeline,
            prepared.X_test,
            prepared.y_test,
        )


def test_empty_evaluation_dataset(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(EvaluationError):
        evaluate_classification_model(
            fitted_iris_pipeline,
            prepared.X_test.iloc[:0],
            prepared.y_test.iloc[:0],
        )


def test_evaluation_length_mismatch(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(EvaluationError):
        evaluate_classification_model(
            fitted_iris_pipeline,
            prepared.X_test,
            prepared.y_test.iloc[:-1],
        )


def test_evaluation_index_mismatch(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(
        EvaluationError,
        match="aligned indices",
    ):
        evaluate_classification_model(
            fitted_iris_pipeline,
            prepared.X_test,
            prepared.y_test.iloc[::-1],
        )


def test_evaluation_requires_dataframe(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    with pytest.raises(EvaluationError):
        evaluate_classification_model(
            fitted_iris_pipeline,
            prepared.X_test.to_numpy(),
            prepared.y_test,
        )


def test_evaluation_does_not_modify_inputs(
    prepared_iris,
    fitted_iris_pipeline,
):
    prepared, _ = prepared_iris

    X_original = prepared.X_test.copy(deep=True)
    y_original = prepared.y_test.copy(deep=True)

    evaluate_classification_model(
        fitted_iris_pipeline,
        prepared.X_test,
        prepared.y_test,
    )

    pd.testing.assert_frame_equal(
        prepared.X_test,
        X_original,
    )

    pd.testing.assert_series_equal(
        prepared.y_test,
        y_original,
    )


def test_evaluation_does_not_refit_model(
    prepared_iris,
    fitted_iris_pipeline,
    monkeypatch,
):
    prepared, _ = prepared_iris

    def forbidden_fit(*args, **kwargs):
        pytest.fail("Evaluation must never refit the model.")

    monkeypatch.setattr(
        fitted_iris_pipeline,
        "fit",
        forbidden_fit,
    )

    monkeypatch.setattr(
        fitted_iris_pipeline.named_steps["model"],
        "fit",
        forbidden_fit,
    )

    evaluate_classification_model(
        fitted_iris_pipeline,
        prepared.X_test,
        prepared.y_test,
    )
