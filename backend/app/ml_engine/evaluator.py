from time import perf_counter

import numpy as np
import pandas as pd

from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    precision_recall_fscore_support,
    roc_auc_score,
)

from sklearn.pipeline import Pipeline
from sklearn.utils.validation import check_is_fitted
from sklearn.exceptions import NotFittedError


class EvaluationError(ValueError):
    """Raised when classification evaluation cannot be performed."""


def normalize_class_label(value):
    """Convert a class label into a JSON-compatible scalar."""

    if isinstance(value, np.generic):
        value = value.item()

    if isinstance(value, bool):
        return value

    if isinstance(value, int):
        return value

    if isinstance(value, float):
        if not np.isfinite(value):
            raise EvaluationError("Class labels must contain finite values.")

        return value

    if isinstance(value, str):
        return value

    raise EvaluationError("Unsupported class label type.")


def safe_metric(value) -> float:
    """Validate and convert a classification metric."""

    result = float(value)

    if not np.isfinite(result):
        raise EvaluationError("Evaluation produced a non-finite metric.")

    if not 0.0 <= result <= 1.0:
        raise EvaluationError("Evaluation metric is outside the valid range.")

    return result


def validate_classification_inputs(
    y_true,
    y_pred,
    class_labels,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Validate labels before calculating metrics."""

    actual = np.asarray(y_true, dtype=object)
    predicted = np.asarray(y_pred, dtype=object)
    labels = np.asarray(class_labels, dtype=object)

    if actual.ndim != 1 or predicted.ndim != 1:
        raise EvaluationError("Actual and predicted labels must be one-dimensional.")

    if labels.ndim != 1:
        raise EvaluationError("Class labels must be one-dimensional.")

    if len(actual) == 0:
        raise EvaluationError("Evaluation requires at least one sample.")

    if len(actual) != len(predicted):
        raise EvaluationError("Actual and predicted labels must have equal lengths.")

    if len(labels) < 2:
        raise EvaluationError("Evaluation requires at least two class labels.")

    if pd.isna(actual).any() or pd.isna(predicted).any() or pd.isna(labels).any():
        raise EvaluationError("Evaluation labels cannot contain missing values.")

    normalized_labels = [normalize_class_label(value) for value in labels]

    normalized_actual = [normalize_class_label(value) for value in actual]

    normalized_predicted = [normalize_class_label(value) for value in predicted]

    all_values = normalized_labels + normalized_actual + normalized_predicted

    contains_strings = any(isinstance(value, str) for value in all_values)

    contains_non_strings = any(not isinstance(value, str) for value in all_values)

    if contains_strings and contains_non_strings:
        raise EvaluationError("String and numerical class labels cannot be mixed.")

    label_set = set(normalized_labels)

    if len(label_set) != len(normalized_labels):
        raise EvaluationError("Class labels must be unique.")

    if not set(normalized_actual).issubset(label_set):
        raise EvaluationError("Actual labels contain unknown classes.")

    if not set(normalized_predicted).issubset(label_set):
        raise EvaluationError("Predicted labels contain unknown classes.")

    actual = np.asarray(normalized_actual)
    predicted = np.asarray(normalized_predicted)
    labels = np.asarray(normalized_labels)

    return actual, predicted, labels


def calculate_classification_metrics(
    y_true,
    y_pred,
    class_labels,
) -> dict:
    """Calculate aggregate classification performance."""

    actual, predicted, labels = validate_classification_inputs(
        y_true,
        y_pred,
        class_labels,
    )

    # Balanced accuracy averages recall over classes
    # represented in the actual evaluation labels.

    observed_class_set = set(actual.tolist())

    observed_labels = [label for label in labels if label in observed_class_set]

    balanced_accuracy = recall_score(
        actual,
        predicted,
        labels=observed_labels,
        average="macro",
        zero_division=0,
    )

    return {
        "accuracy": safe_metric(accuracy_score(actual, predicted)),
        "balanced_accuracy": safe_metric(balanced_accuracy),
        "precision_macro": safe_metric(
            precision_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "recall_macro": safe_metric(
            recall_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "f1_macro": safe_metric(
            f1_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "f1_weighted": safe_metric(
            f1_score(
                actual,
                predicted,
                labels=labels,
                average="weighted",
                zero_division=0,
            )
        ),
    }


def calculate_confusion_matrix(
    y_true,
    y_pred,
    class_labels,
) -> dict:
    """Generate a confusion matrix with explicit class ordering."""

    actual, predicted, labels = validate_classification_inputs(
        y_true,
        y_pred,
        class_labels,
    )

    matrix = confusion_matrix(
        actual,
        predicted,
        labels=labels,
    )

    return {
        "labels": [normalize_class_label(label) for label in labels],
        "matrix": matrix.astype(int).tolist(),
    }


def calculate_classification_report(
    y_true,
    y_pred,
    class_labels,
) -> list[dict]:
    """Generate structured per-class evaluation results."""

    actual, predicted, labels = validate_classification_inputs(
        y_true,
        y_pred,
        class_labels,
    )

    precision, recall, f1, support = precision_recall_fscore_support(
        actual,
        predicted,
        labels=labels,
        average=None,
        zero_division=0,
    )

    return [
        {
            "label": normalize_class_label(label),
            "precision": safe_metric(precision[index]),
            "recall": safe_metric(recall[index]),
            "f1_score": safe_metric(f1[index]),
            "support": int(support[index]),
        }
        for index, label in enumerate(labels)
    ]


def calculate_roc_auc(
    pipeline: Pipeline,
    X_test: pd.DataFrame,
    y_true,
    class_labels,
) -> dict:
    """Calculate ROC-AUC when suitable model scores are available."""

    actual, _, labels = validate_classification_inputs(
        y_true,
        y_true,
        class_labels,
    )

    if not hasattr(pipeline, "classes_"):
        raise EvaluationError("The fitted model must expose classification labels.")

    if not np.array_equal(
        labels,
        np.asarray(pipeline.classes_),
    ):
        raise EvaluationError("ROC-AUC class ordering must match the fitted model.")

    if len(X_test) != len(actual):
        raise EvaluationError("Features and evaluation labels must have equal lengths.")

    if set(actual.tolist()) != set(labels.tolist()):
        return {
            "available": False,
            "score": None,
            "method": None,
            "reason": (
                "Not all trained classes are represented " "in the evaluation dataset."
            ),
        }

    class_count = len(labels)

    if hasattr(pipeline, "predict_proba"):
        probabilities = np.asarray(
            pipeline.predict_proba(X_test),
            dtype=float,
        )

        expected_shape = (
            len(actual),
            class_count,
        )

        if probabilities.shape != expected_shape:
            raise EvaluationError("Unexpected probability prediction shape.")

        if not np.isfinite(probabilities).all():
            raise EvaluationError("Probability predictions contain non-finite values.")

        if (probabilities < 0).any() or (probabilities > 1).any():
            raise EvaluationError(
                "Probability predictions are outside the valid range."
            )

        if not np.allclose(
            probabilities.sum(axis=1),
            1.0,
        ):
            raise EvaluationError("Class probabilities must sum to one.")

        if class_count == 2:
            binary_target = (actual == labels[1]).astype(int)

            score = roc_auc_score(
                binary_target,
                probabilities[:, 1],
            )

            method = "binary_probability"

        else:
            # Calculate macro one-vs-rest ROC-AUC
            # using the fitted model's class ordering.

            class_scores = []

            for index, label in enumerate(labels):
                binary_target = (actual == label).astype(int)

                class_score = roc_auc_score(
                    binary_target,
                    probabilities[:, index],
                )

                class_scores.append(class_score)

            score = np.mean(class_scores)

            method = "multiclass_ovr_macro_probability"

        return {
            "available": True,
            "score": safe_metric(score),
            "method": method,
            "reason": None,
        }

    if class_count == 2 and hasattr(pipeline, "decision_function"):
        decision_scores = np.asarray(
            pipeline.decision_function(X_test),
            dtype=float,
        )

        if decision_scores.shape != (len(actual),):
            raise EvaluationError("Unexpected binary decision score shape.")

        if not np.isfinite(decision_scores).all():
            raise EvaluationError("Decision scores contain non-finite values.")

        binary_target = (actual == labels[1]).astype(int)

        score = roc_auc_score(
            binary_target,
            decision_scores,
        )

        return {
            "available": True,
            "score": safe_metric(score),
            "method": "binary_decision_function",
            "reason": None,
        }

    return {
        "available": False,
        "score": None,
        "method": None,
        "reason": (
            "The model does not provide suitable scores "
            "for the supported ROC-AUC calculation."
        ),
    }


def evaluate_classification_model(
    pipeline: Pipeline,
    X_test: pd.DataFrame,
    y_test: pd.Series,
) -> dict:
    """Evaluate a fitted classification pipeline."""

    try:
        check_is_fitted(pipeline)

    except NotFittedError as exc:
        raise EvaluationError(
            "The classification pipeline must be fitted " "before evaluation."
        ) from exc

    if not isinstance(X_test, pd.DataFrame):
        raise EvaluationError("Evaluation features must be a pandas DataFrame.")

    if len(X_test) == 0:
        raise EvaluationError("Evaluation dataset cannot be empty.")

    if len(X_test) != len(y_test):
        raise EvaluationError("Evaluation features and labels must have equal lengths.")

    if isinstance(y_test, pd.Series):
        if not X_test.index.equals(y_test.index):
            raise EvaluationError(
                "Evaluation features and labels must have aligned indices."
            )

    if not hasattr(pipeline, "classes_"):
        raise EvaluationError("The fitted pipeline must expose classification labels.")

    class_labels = pipeline.classes_

    start_time = perf_counter()

    predictions = pipeline.predict(X_test)

    prediction_duration = perf_counter() - start_time

    metrics = calculate_classification_metrics(
        y_true=y_test,
        y_pred=predictions,
        class_labels=class_labels,
    )

    matrix = calculate_confusion_matrix(
        y_true=y_test,
        y_pred=predictions,
        class_labels=class_labels,
    )

    report = calculate_classification_report(
        y_true=y_test,
        y_pred=predictions,
        class_labels=class_labels,
    )

    roc_auc = calculate_roc_auc(
        pipeline=pipeline,
        X_test=X_test,
        y_true=y_test,
        class_labels=class_labels,
    )

    return {
        "sample_count": int(len(X_test)),
        "class_count": int(len(class_labels)),
        "metrics": metrics,
        "confusion_matrix": matrix,
        "classification_report": report,
        "roc_auc": roc_auc,
        "prediction_duration_seconds": float(prediction_duration),
    }
