
import json

from copy import deepcopy
from datetime import datetime, timedelta, timezone
from statistics import mean, pstdev
from uuid import uuid4

import pytest

from pydantic import ValidationError
from sklearn.datasets import load_iris, load_breast_cancer

from app.ml_engine.trainer import train_classification_model
from app.schemas.training import ExperimentConfig

from app.schemas.training_run import (
    CandidateResultResponse,
    ModelSelectionResponse,
    ClassificationMetricsResponse,
    ConfusionMatrixResponse,
    ClassReportResponse,
    ROCAUCResponse,
    ClassificationEvaluationResponse,
    FeatureSchemaResponse,
    TrainingDurationsResponse,
    TrainingMetadataResponse,
    TrainingRunSummaryResponse,
    TrainingRunResponse,
    TrainingRunListResponse,
)


# ============================================================
# Fixtures and helpers
# ============================================================


METADATA_FIELDS = (
    "best_model_hyperparameters",
    "feature_schema",
    "target_column",
    "excluded_columns",
    "train_size",
    "test_size",
    "total_size",
    "feature_count",
    "class_count",
    "durations",
)


@pytest.fixture(scope="module")
def config():
    return ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": "target",
            },
        },
    })


@pytest.fixture(scope="module")
def iris_result(config):
    return train_classification_model(
        dataframe=load_iris(as_frame=True).frame.copy(),
        config=config,
    )


@pytest.fixture(scope="module")
def breast_cancer_result(config):
    return train_classification_model(
        dataframe=load_breast_cancer(
            as_frame=True
        ).frame.copy(),
        config=config,
    )


@pytest.fixture
def candidate_payload():
    scores = (0.90, 0.95, 0.85, 0.90, 0.95)

    return {
        "model_name": "random_forest",
        "status": "success",
        "selection_metric": "f1_macro",
        "hyperparameters": {"n_estimators": 100},
        "fold_scores": scores,
        "mean_score": mean(scores),
        "std_score": pstdev(scores),
        "duration_seconds": 1.5,
        "error_message": None,
    }


@pytest.fixture
def selection_payload(iris_result):
    return deepcopy(
        iris_result.to_dict()["selection_result"]
    )


@pytest.fixture
def evaluation_payload(iris_result):
    return deepcopy(
        iris_result.to_dict()["evaluation_result"]
    )


@pytest.fixture
def metadata_payload(iris_result):
    payload = iris_result.to_dict()

    return deepcopy({
        field: payload[field]
        for field in METADATA_FIELDS
    })


@pytest.fixture
def pending_payload(config):
    now = datetime.now(timezone.utc)

    return {
        "id": uuid4(),
        "experiment_id": uuid4(),
        "status": "pending",
        "configuration_snapshot": config.model_dump(
            mode="json"
        ),
        "dataset_checksum": "a" * 64,
        "environment_metadata": {
            "python": "3.11",
            "scikit_learn": "test-version",
        },
        "best_model_name": None,
        "best_cv_score": None,
        "selection_result": None,
        "evaluation_result": None,
        "training_metadata": None,
        "error_message": None,
        "created_at": now,
        "started_at": None,
        "completed_at": None,
    }


@pytest.fixture
def running_payload(pending_payload):
    payload = deepcopy(pending_payload)

    payload.update(
        status="running",
        started_at=payload["created_at"] + timedelta(
            seconds=1
        ),
    )

    return payload


@pytest.fixture
def successful_payload(running_payload, iris_result):
    payload = deepcopy(running_payload)

    result = iris_result.to_dict()

    payload.update(
        status="succeeded",
        completed_at=payload["started_at"] + timedelta(
            seconds=iris_result.total_duration_seconds
        ),
        best_model_name=result["best_model_name"],
        best_cv_score=result["best_cv_score"],
        selection_result=deepcopy(
            result["selection_result"]
        ),
        evaluation_result=deepcopy(
            result["evaluation_result"]
        ),
        training_metadata=deepcopy({
            field: result[field]
            for field in METADATA_FIELDS
        }),
    )

    return payload


@pytest.fixture
def failed_payload(running_payload):
    payload = deepcopy(running_payload)

    payload.update(
        status="failed",
        completed_at=payload["started_at"] + timedelta(
            seconds=1
        ),
        error_message="Training could not be completed.",
    )

    return payload


@pytest.fixture
def successful_run(successful_payload):
    return TrainingRunResponse.model_validate(
        successful_payload
    )


def make_summary(run):
    """Explicitly project detail fields into a summary."""

    return TrainingRunSummaryResponse.model_validate({
        field: getattr(run, field)
        for field in TrainingRunSummaryResponse.model_fields
    })


@pytest.fixture
def summary(successful_run):
    return make_summary(successful_run)


def set_nested_value(payload, path, value):
    """Replace a nested field for negative validation tests."""

    current = payload

    for key in path[:-1]:
        current = current[key]

    current[path[-1]] = value


# ============================================================
# Candidate result tests
# ============================================================


def test_successful_candidate(candidate_payload):
    candidate = CandidateResultResponse.model_validate(
        candidate_payload
    )

    assert candidate.status == "success"
    assert len(candidate.fold_scores) == 5


@pytest.mark.parametrize("status", ["failed", "skipped"])
def test_unsuccessful_candidate(candidate_payload, status):
    candidate_payload.update(
        status=status,
        fold_scores=(),
        mean_score=None,
        std_score=None,
        error_message="Candidate could not be evaluated.",
    )

    candidate = CandidateResultResponse.model_validate(
        candidate_payload
    )

    assert candidate.status == status
    assert candidate.mean_score is None


@pytest.mark.parametrize(
    "field,value",
    [
        ("model_name", "unsupported"),
        ("status", "unknown"),
        ("selection_metric", "unknown"),
        ("mean_score", -0.1),
        ("mean_score", 1.1),
        ("mean_score", float("nan")),
        ("mean_score", float("inf")),
        ("mean_score", None),
        ("mean_score", 0.0),
        ("std_score", None),
        ("std_score", 0.9),
        ("std_score", -0.1),
        ("std_score", float("nan")),
        ("duration_seconds", -1),
        ("duration_seconds", float("inf")),
        ("duration_seconds", float("nan")),
        ("fold_scores", ()),
        ("fold_scores", (0.9,)),
        ("fold_scores", (0.9,) * 11),
        ("fold_scores", (0.9, -0.1)),
        ("fold_scores", (0.9, 1.1)),
        ("fold_scores", (0.9, float("nan"))),
        ("error_message", "Unexpected error"),
        ("hyperparameters", {"C": float("inf")}),
        ("hyperparameters", {"C": []}),
    ],
)
def test_reject_invalid_candidate(
    candidate_payload,
    field,
    value,
):
    candidate_payload[field] = value

    with pytest.raises(ValidationError):
        CandidateResultResponse.model_validate(
            candidate_payload
        )


@pytest.mark.parametrize("status", ["failed", "skipped"])
@pytest.mark.parametrize(
    "field,value",
    [
        ("fold_scores", (0.9, 0.8)),
        ("mean_score", 0.9),
        ("std_score", 0.1),
        ("error_message", None),
        ("error_message", ""),
        ("error_message", "   "),
        ("error_message", "x" * 1001),
    ],
)
def test_reject_invalid_unsuccessful_candidate(
    candidate_payload,
    status,
    field,
    value,
):
    candidate_payload.update(
        status=status,
        fold_scores=(),
        mean_score=None,
        std_score=None,
        error_message="Candidate unavailable.",
    )

    candidate_payload[field] = value

    with pytest.raises(ValidationError):
        CandidateResultResponse.model_validate(
            candidate_payload
        )


# ============================================================
# Model selection tests
# ============================================================


def test_actual_model_selection(selection_payload):
    selection = ModelSelectionResponse.model_validate(
        selection_payload
    )

    assert selection.successful_count == 5
    assert selection.failed_count == 0
    assert selection.skipped_count == 0


def test_selection_computed_fields(selection_payload):
    selection = ModelSelectionResponse.model_validate(
        selection_payload
    )

    serialized = selection.model_dump(mode="json")

    assert serialized["successful_count"] == 5
    assert serialized["failed_count"] == 0
    assert serialized["skipped_count"] == 0


def test_selection_persistence_roundtrip(selection_payload):
    selection = ModelSelectionResponse.model_validate(
        selection_payload
    )

    persisted = selection.model_dump(
        mode="json",
        exclude_computed_fields=True,
    )

    assert "successful_count" not in persisted

    restored = ModelSelectionResponse.model_validate(
        persisted
    )

    assert restored == selection


def test_selection_with_no_successful_candidates(
    candidate_payload,
):
    candidate_payload.update(
        status="failed",
        fold_scores=(),
        mean_score=None,
        std_score=None,
        error_message="Candidate failed.",
    )

    selection = ModelSelectionResponse(
        selection_metric="f1_macro",
        n_splits=5,
        cv_random_state=42,
        candidates=[candidate_payload],
        ranked_candidates=[],
        best_model_name=None,
        total_duration_seconds=2.0,
    )

    assert selection.successful_count == 0
    assert selection.failed_count == 1
    assert selection.best_model_name is None


def test_selection_with_mixed_statuses(candidate_payload):
    failed = deepcopy(candidate_payload)

    failed.update(
        model_name="knn",
        status="failed",
        fold_scores=(),
        mean_score=None,
        std_score=None,
        error_message="Candidate failed.",
    )

    skipped = deepcopy(failed)

    skipped.update(
        model_name="svm",
        status="skipped",
        error_message="Resource limit exceeded.",
    )

    selection = ModelSelectionResponse(
        selection_metric="f1_macro",
        n_splits=5,
        cv_random_state=42,
        candidates=[candidate_payload, failed, skipped],
        ranked_candidates=[candidate_payload],
        best_model_name="random_forest",
        total_duration_seconds=5.0,
    )

    assert selection.successful_count == 1
    assert selection.failed_count == 1
    assert selection.skipped_count == 1


@pytest.mark.parametrize(
    "field,value",
    [
        ("n_splits", 1),
        ("n_splits", 11),
        ("n_splits", 3),
        ("cv_random_state", -1),
        ("cv_random_state", 4294967296),
        ("selection_metric", "accuracy"),
        ("best_model_name", None),
        ("best_model_name", "unsupported"),
        ("candidates", []),
        ("ranked_candidates", []),
        ("total_duration_seconds", -1),
        ("total_duration_seconds", float("inf")),
    ],
)
def test_reject_invalid_selection(
    selection_payload,
    field,
    value,
):
    selection_payload[field] = value

    with pytest.raises(ValidationError):
        ModelSelectionResponse.model_validate(
            selection_payload
        )


def test_reject_duplicate_candidates(selection_payload):
    candidates = list(selection_payload["candidates"])

    candidates[1] = deepcopy(candidates[0])

    selection_payload["candidates"] = candidates

    with pytest.raises(ValidationError):
        ModelSelectionResponse.model_validate(
            selection_payload
        )


def test_reject_incorrect_ranking(selection_payload):
    selection_payload["ranked_candidates"] = tuple(
        reversed(selection_payload["ranked_candidates"])
    )

    with pytest.raises(ValidationError):
        ModelSelectionResponse.model_validate(
            selection_payload
        )


def test_reject_incorrect_winner(selection_payload):
    selection_payload["best_model_name"] = (
        selection_payload["ranked_candidates"][1][
            "model_name"
        ]
    )

    with pytest.raises(ValidationError):
        ModelSelectionResponse.model_validate(
            selection_payload
        )


# ============================================================
# Classification metrics tests
# ============================================================


@pytest.mark.parametrize(
    "metric",
    [
        "accuracy",
        "balanced_accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
    ],
)
@pytest.mark.parametrize(
    "value",
    [-0.1, 1.1, float("nan"), float("inf")],
)
def test_reject_invalid_metric(
    evaluation_payload,
    metric,
    value,
):
    metrics = evaluation_payload["metrics"]

    metrics[metric] = value

    with pytest.raises(ValidationError):
        ClassificationMetricsResponse.model_validate(
            metrics
        )


# ============================================================
# Confusion matrix tests
# ============================================================


def test_valid_confusion_matrix():
    matrix = ConfusionMatrixResponse(
        labels=["negative", "positive"],
        matrix=[[45, 5], [10, 40]],
    )

    assert sum(map(sum, matrix.matrix)) == 100


@pytest.mark.parametrize(
    "labels,matrix",
    [
        ([0], [[1]]),
        ([0, 0], [[1, 0], [0, 1]]),
        ([0, "positive"], [[1, 0], [0, 1]]),
        ([0, 1], [[1, 0]]),
        ([0, 1], [[1], [0, 1]]),
        ([0, 1], [[1, 0], [0, 1], [1, 0]]),
        ([0, 1], [[0, 0], [0, 0]]),
        ([0, 1], [[-1, 0], [0, 1]]),
        ([0, 1], [[1.5, 0], [0, 1]]),
        ([0, 1], [[True, 0], [0, 1]]),
    ],
)
def test_reject_invalid_confusion_matrix(labels, matrix):
    with pytest.raises(ValidationError):
        ConfusionMatrixResponse(
            labels=labels,
            matrix=matrix,
        )


# ============================================================
# Individual class report tests
# ============================================================


def test_valid_class_report():
    report = ClassReportResponse(
        label="positive",
        precision=0.8,
        recall=0.9,
        f1_score=0.8470588235294118,
        support=50,
    )

    assert report.support == 50


@pytest.mark.parametrize(
    "field,value",
    [
        ("precision", -0.1),
        ("recall", 1.1),
        ("f1_score", float("nan")),
        ("support", -1),
        ("support", 1.5),
        ("support", True),
    ],
)
def test_reject_invalid_class_report(field, value):
    payload = {
        "label": "positive",
        "precision": 0.8,
        "recall": 0.9,
        "f1_score": 0.85,
        "support": 50,
    }

    payload[field] = value

    with pytest.raises(ValidationError):
        ClassReportResponse.model_validate(payload)


# ============================================================
# ROC-AUC tests
# ============================================================


@pytest.mark.parametrize(
    "method",
    [
        "binary_probability",
        "binary_decision_function",
        "multiclass_ovr_macro_probability",
    ],
)
def test_available_roc_auc(method):
    result = ROCAUCResponse(
        available=True,
        score=0.95,
        method=method,
        reason=None,
    )

    assert result.available is True


def test_unavailable_roc_auc():
    result = ROCAUCResponse(
        available=False,
        score=None,
        method=None,
        reason="ROC-AUC is unavailable.",
    )

    assert result.available is False


@pytest.mark.parametrize(
    "field,value",
    [
        ("score", None),
        ("score", -0.1),
        ("score", 1.1),
        ("score", float("nan")),
        ("method", None),
        ("method", "unsupported"),
        ("reason", "Unexpected reason"),
        ("available", False),
    ],
)
def test_reject_invalid_available_roc_auc(field, value):
    payload = {
        "available": True,
        "score": 0.95,
        "method": "binary_probability",
        "reason": None,
    }

    payload[field] = value

    with pytest.raises(ValidationError):
        ROCAUCResponse.model_validate(payload)


@pytest.mark.parametrize(
    "field,value",
    [
        ("score", 0.95),
        ("method", "binary_probability"),
        ("reason", None),
        ("reason", ""),
        ("reason", "   "),
    ],
)
def test_reject_invalid_unavailable_roc_auc(field, value):
    payload = {
        "available": False,
        "score": None,
        "method": None,
        "reason": "Unavailable.",
    }

    payload[field] = value

    with pytest.raises(ValidationError):
        ROCAUCResponse.model_validate(payload)


# ============================================================
# Complete evaluation tests
# ============================================================


def test_actual_multiclass_evaluation(evaluation_payload):
    result = ClassificationEvaluationResponse.model_validate(
        evaluation_payload
    )

    assert result.class_count == 3
    assert result.sample_count == 30


def test_actual_binary_evaluation(breast_cancer_result):
    result = ClassificationEvaluationResponse.model_validate(
        breast_cancer_result.to_dict()["evaluation_result"]
    )

    assert result.class_count == 2
    assert result.sample_count == 114


@pytest.mark.parametrize(
    "metric",
    [
        "accuracy",
        "balanced_accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
    ],
)
def test_reject_inconsistent_aggregate_metric(
    evaluation_payload,
    metric,
):
    original = evaluation_payload["metrics"][metric]

    evaluation_payload["metrics"][metric] = (
        0.0 if original > 0 else 1.0
    )

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


@pytest.mark.parametrize(
    "field",
    ["precision", "recall", "f1_score"],
)
def test_reject_inconsistent_class_metric(
    evaluation_payload,
    field,
):
    item = evaluation_payload["classification_report"][0]

    item[field] = 0.0 if item[field] > 0 else 1.0

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


def test_reject_inconsistent_class_support(
    evaluation_payload,
):
    evaluation_payload["classification_report"][0][
        "support"
    ] += 1

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


@pytest.mark.parametrize(
    "field,value",
    [
        ("sample_count", 31),
        ("sample_count", 0),
        ("class_count", 2),
        ("class_count", 101),
        ("classification_report", []),
        ("prediction_duration_seconds", -1),
        ("prediction_duration_seconds", float("nan")),
    ],
)
def test_reject_invalid_evaluation(
    evaluation_payload,
    field,
    value,
):
    evaluation_payload[field] = value

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


def test_reject_incorrect_report_order(evaluation_payload):
    evaluation_payload["classification_report"] = list(
        reversed(evaluation_payload["classification_report"])
    )

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


def test_reject_binary_auc_for_multiclass(
    evaluation_payload,
):
    evaluation_payload["roc_auc"] = {
        "available": True,
        "score": 0.95,
        "method": "binary_probability",
        "reason": None,
    }

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            evaluation_payload
        )


def test_reject_multiclass_auc_for_binary(
    breast_cancer_result,
):
    payload = deepcopy(
        breast_cancer_result.to_dict()["evaluation_result"]
    )

    payload["roc_auc"] = {
        "available": True,
        "score": 0.95,
        "method": "multiclass_ovr_macro_probability",
        "reason": None,
    }

    with pytest.raises(ValidationError):
        ClassificationEvaluationResponse.model_validate(
            payload
        )


# ============================================================
# Feature schema tests
# ============================================================


@pytest.fixture
def feature_payload():
    return {
        "feature_columns": ["age", "department", "active"],
        "numerical_columns": ["age"],
        "categorical_columns": ["department"],
        "boolean_columns": ["active"],
    }


def test_valid_feature_schema(feature_payload):
    schema = FeatureSchemaResponse.model_validate(
        feature_payload
    )

    assert len(schema.feature_columns) == 3


@pytest.mark.parametrize(
    "field,value",
    [
        ("feature_columns", []),
        ("feature_columns", ["age", "age", "active"]),
        ("feature_columns", ["age", "", "active"]),
        ("numerical_columns", ["age", "age"]),
        ("numerical_columns", ["age", "department"]),
        ("numerical_columns", ["unknown"]),
        ("categorical_columns", []),
        ("boolean_columns", ["department"]),
        ("boolean_columns", []),
    ],
)
def test_reject_invalid_feature_schema(
    feature_payload,
    field,
    value,
):
    feature_payload[field] = value

    with pytest.raises(ValidationError):
        FeatureSchemaResponse.model_validate(
            feature_payload
        )


# ============================================================
# Training duration tests
# ============================================================


@pytest.fixture
def duration_payload():
    return {
        "data_preparation_seconds": 1.0,
        "model_selection_seconds": 4.0,
        "final_training_seconds": 2.0,
        "evaluation_seconds": 1.0,
        "total_seconds": 8.5,
    }


def test_valid_durations(duration_payload):
    durations = TrainingDurationsResponse.model_validate(
        duration_payload
    )

    assert durations.total_seconds == 8.5


@pytest.mark.parametrize(
    "field,value",
    [
        ("data_preparation_seconds", -1),
        ("model_selection_seconds", -1),
        ("final_training_seconds", float("nan")),
        ("evaluation_seconds", float("inf")),
        ("total_seconds", -1),
        ("total_seconds", 7.0),
        ("total_seconds", float("nan")),
    ],
)
def test_reject_invalid_durations(
    duration_payload,
    field,
    value,
):
    duration_payload[field] = value

    with pytest.raises(ValidationError):
        TrainingDurationsResponse.model_validate(
            duration_payload
        )


# ============================================================
# Training metadata tests
# ============================================================


def test_actual_training_metadata(metadata_payload):
    metadata = TrainingMetadataResponse.model_validate(
        metadata_payload
    )

    assert metadata.train_size == 120
    assert metadata.test_size == 30
    assert metadata.total_size == 150
    assert metadata.feature_count == 4


@pytest.mark.parametrize(
    "field,value",
    [
        ("train_size", 0),
        ("train_size", 1),
        ("test_size", 0),
        ("test_size", 1),
        ("total_size", 151),
        ("feature_count", 5),
        ("class_count", 1),
        ("class_count", 101),
        ("target_column", ""),
        ("target_column", "   "),
        ("excluded_columns", ["id", "id"]),
        ("excluded_columns", [""]),
        ("excluded_columns", ["target"]),
    ],
)
def test_reject_invalid_metadata(
    metadata_payload,
    field,
    value,
):
    metadata_payload[field] = value

    with pytest.raises(ValidationError):
        TrainingMetadataResponse.model_validate(
            metadata_payload
        )


def test_reject_target_as_feature(metadata_payload):
    metadata_payload["target_column"] = (
        metadata_payload["feature_schema"][
            "feature_columns"
        ][0]
    )

    with pytest.raises(ValidationError):
        TrainingMetadataResponse.model_validate(
            metadata_payload
        )


def test_reject_excluded_feature(metadata_payload):
    metadata_payload["excluded_columns"] = [
        metadata_payload["feature_schema"][
            "feature_columns"
        ][0]
    ]

    with pytest.raises(ValidationError):
        TrainingMetadataResponse.model_validate(
            metadata_payload
        )


# ============================================================
# Training lifecycle tests
# ============================================================


def test_pending_run(pending_payload):
    run = TrainingRunResponse.model_validate(
        pending_payload
    )

    assert run.status == "pending"
    assert run.started_at is None


def test_running_run(running_payload):
    run = TrainingRunResponse.model_validate(
        running_payload
    )

    assert run.status == "running"
    assert run.started_at is not None


def test_successful_run(successful_run):
    assert successful_run.status == "succeeded"
    assert successful_run.best_model_name is not None
    assert successful_run.evaluation_result is not None


def test_failed_run(failed_payload):
    run = TrainingRunResponse.model_validate(
        failed_payload
    )

    assert run.status == "failed"
    assert run.error_message is not None


def test_failure_before_start(pending_payload):
    pending_payload.update(
        status="failed",
        completed_at=pending_payload["created_at"],
        error_message="Dataset unavailable.",
    )

    run = TrainingRunResponse.model_validate(
        pending_payload
    )

    assert run.started_at is None


def test_failed_run_retains_selection(
    failed_payload,
    selection_payload,
):
    failed_payload["selection_result"] = selection_payload

    run = TrainingRunResponse.model_validate(
        failed_payload
    )

    assert run.selection_result is not None
    assert run.evaluation_result is None


@pytest.mark.parametrize(
    "field",
    ["started_at", "completed_at"],
)
def test_reject_pending_timestamps(
    pending_payload,
    field,
):
    pending_payload[field] = pending_payload["created_at"]

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            pending_payload
        )


def test_reject_running_without_start(running_payload):
    running_payload["started_at"] = None

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            running_payload
        )


def test_reject_running_with_completion(running_payload):
    running_payload["completed_at"] = (
        running_payload["started_at"]
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            running_payload
        )


@pytest.mark.parametrize(
    "field",
    [
        "started_at",
        "completed_at",
        "best_model_name",
        "best_cv_score",
        "selection_result",
        "evaluation_result",
        "training_metadata",
    ],
)
def test_reject_incomplete_successful_run(
    successful_payload,
    field,
):
    successful_payload[field] = None

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


@pytest.mark.parametrize(
    "message",
    [None, "", "   ", "x" * 1001],
)
def test_reject_invalid_failure_message(
    failed_payload,
    message,
):
    failed_payload["error_message"] = message

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            failed_payload
        )


def test_reject_failed_without_completion(failed_payload):
    failed_payload["completed_at"] = None

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            failed_payload
        )


@pytest.mark.parametrize(
    "field,value",
    [
        ("best_model_name", "svm"),
        ("best_cv_score", 0.9),
        ("error_message", "Unexpected error"),
        ("status", "unknown"),
        ("dataset_checksum", "invalid"),
        ("dataset_checksum", "A" * 64),
        ("environment_metadata", {}),
        ("environment_metadata", {"python": ""}),
        ("environment_metadata", {"": "3.11"}),
    ],
)
def test_reject_invalid_pending_run(
    pending_payload,
    field,
    value,
):
    pending_payload[field] = value

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            pending_payload
        )


@pytest.mark.parametrize(
    "field",
    ["created_at", "started_at", "completed_at"],
)
def test_reject_naive_run_timestamps(
    successful_payload,
    field,
):
    successful_payload[field] = (
        successful_payload[field].replace(tzinfo=None)
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_start_before_creation(successful_payload):
    successful_payload["started_at"] = (
        successful_payload["created_at"]
        - timedelta(seconds=1)
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_completion_before_start(successful_payload):
    successful_payload["completed_at"] = (
        successful_payload["started_at"]
        - timedelta(milliseconds=1)
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_selection_in_active_run(
    running_payload,
    selection_payload,
):
    running_payload["selection_result"] = selection_payload

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            running_payload
        )


def test_reject_evaluation_in_failed_run(
    failed_payload,
    evaluation_payload,
):
    failed_payload["evaluation_result"] = evaluation_payload

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            failed_payload
        )


def test_reject_metadata_in_failed_run(
    failed_payload,
    metadata_payload,
):
    failed_payload["training_metadata"] = metadata_payload

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            failed_payload
        )


# ============================================================
# Cross-object consistency tests
# ============================================================


@pytest.mark.parametrize(
    "path,value",
    [
        (
            ("configuration_snapshot", "training",
             "selection_metric"),
            "accuracy",
        ),
        (
            ("configuration_snapshot", "training",
             "cross_validation", "n_splits"),
            3,
        ),
        (
            ("configuration_snapshot", "training",
             "cross_validation", "random_state"),
            123,
        ),
        (
            ("configuration_snapshot", "training",
             "selected_models"),
            ["random_forest"],
        ),
        (
            ("configuration_snapshot", "training",
             "hyperparameters", "random_forest",
             "n_estimators"),
            200,
        ),
        (
            ("configuration_snapshot", "data_preparation",
             "feature_selection", "target_column"),
            "wrong_target",
        ),
        (
            ("configuration_snapshot", "data_preparation",
             "feature_selection", "excluded_columns"),
            ["id"],
        ),
        (
            ("training_metadata", "best_model_hyperparameters"),
            {},
        ),
        (
            ("training_metadata", "target_column"),
            "wrong_target",
        ),
        (
            ("training_metadata", "excluded_columns"),
            ["id"],
        ),
    ],
)
def test_reject_inconsistent_configuration_snapshot(
    successful_payload,
    path,
    value,
):
    set_nested_value(
        successful_payload,
        path,
        value,
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_inconsistent_winning_model(
    successful_payload,
):
    current = successful_payload["best_model_name"]

    successful_payload["best_model_name"] = (
        "random_forest"
        if current != "random_forest"
        else "svm"
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_inconsistent_winning_score(
    successful_payload,
):
    current = successful_payload["best_cv_score"]

    successful_payload["best_cv_score"] = (
        0.0 if current > 0 else 1.0
    )

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_evaluation_sample_mismatch(
    successful_payload,
):
    metadata = successful_payload["training_metadata"]

    metadata["test_size"] += 1
    metadata["total_size"] += 1

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_evaluation_class_mismatch(
    successful_payload,
):
    successful_payload["training_metadata"][
        "class_count"
    ] = 2

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_selection_duration_mismatch(
    successful_payload,
):
    durations = successful_payload["training_metadata"][
        "durations"
    ]

    durations["model_selection_seconds"] += 1
    durations["total_seconds"] += 1

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


def test_reject_prediction_duration_mismatch(
    successful_payload,
):
    duration = successful_payload["training_metadata"][
        "durations"
    ]["evaluation_seconds"]

    successful_payload["evaluation_result"][
        "prediction_duration_seconds"
    ] = duration + 1

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            successful_payload
        )


# ============================================================
# Serialization and lightweight history tests
# ============================================================


def test_strict_json_serialization(successful_run):
    payload = successful_run.model_dump(mode="json")

    encoded = json.dumps(
        payload,
        allow_nan=False,
    )

    assert isinstance(encoded, str)
    assert "fitted_pipeline" not in payload


def test_complete_persistence_roundtrip(successful_run):
    payload = successful_run.model_dump(
        mode="json",
        exclude_computed_fields=True,
    )

    restored = TrainingRunResponse.model_validate(
        json.loads(
            json.dumps(payload, allow_nan=False)
        )
    )

    assert restored == successful_run


def test_response_from_attributes(successful_payload):
    class TrainingRunObject:
        pass

    instance = TrainingRunObject()

    for field, value in successful_payload.items():
        setattr(instance, field, value)

    run = TrainingRunResponse.model_validate(instance)

    assert run.id == successful_payload["id"]


def test_lightweight_summary_projection(successful_run):
    """Regression test for Pydantic subclass conversion."""

    summary = make_summary(successful_run)

    assert type(summary) is TrainingRunSummaryResponse

    assert summary is not successful_run

    payload = summary.model_dump(mode="json")

    assert set(payload) == set(
        TrainingRunSummaryResponse.model_fields
    )

    assert len(payload) == 9


@pytest.mark.parametrize(
    "field",
    [
        "selection_result",
        "evaluation_result",
        "training_metadata",
        "configuration_snapshot",
        "environment_metadata",
        "dataset_checksum",
    ],
)
def test_summary_excludes_detailed_fields(summary, field):
    assert field not in summary.model_dump(mode="json")


def test_training_history(summary):
    history = TrainingRunListResponse(
        experiment_id=summary.experiment_id,
        runs=[summary],
        total=1,
        limit=20,
        offset=0,
    )

    assert len(history.runs) == 1


def test_empty_training_history():
    history = TrainingRunListResponse(
        experiment_id=uuid4(),
        runs=[],
        total=0,
        limit=20,
        offset=0,
    )

    assert history.runs == []


def test_history_offset_beyond_total():
    history = TrainingRunListResponse(
        experiment_id=uuid4(),
        runs=[],
        total=5,
        limit=20,
        offset=10,
    )

    assert history.runs == []


@pytest.mark.parametrize(
    "field,value",
    [
        ("total", -1),
        ("total", 0),
        ("limit", 0),
        ("limit", 101),
        ("offset", -1),
        ("offset", 1),
    ],
)
def test_reject_invalid_history_pagination(
    summary,
    field,
    value,
):
    payload = {
        "experiment_id": summary.experiment_id,
        "runs": [summary],
        "total": 1,
        "limit": 20,
        "offset": 0,
    }

    payload[field] = value

    with pytest.raises(ValidationError):
        TrainingRunListResponse.model_validate(
            payload
        )


def test_reject_duplicate_runs(summary):
    with pytest.raises(ValidationError):
        TrainingRunListResponse(
            experiment_id=summary.experiment_id,
            runs=[summary, summary],
            total=2,
            limit=20,
            offset=0,
        )


def test_reject_foreign_experiment_run(summary):
    with pytest.raises(ValidationError):
        TrainingRunListResponse(
            experiment_id=uuid4(),
            runs=[summary],
            total=1,
            limit=20,
            offset=0,
        )


def test_reject_history_exceeding_limit(summary):
    second = summary.model_copy(
        update={"id": uuid4()}
    )

    with pytest.raises(ValidationError):
        TrainingRunListResponse(
            experiment_id=summary.experiment_id,
            runs=[summary, second],
            total=2,
            limit=1,
            offset=0,
        )


def test_history_json_serialization(summary):
    history = TrainingRunListResponse(
        experiment_id=summary.experiment_id,
        runs=[summary],
        total=1,
        limit=20,
        offset=0,
    )

    payload = history.model_dump(mode="json")

    json.dumps(payload, allow_nan=False)

    assert set(payload["runs"][0]) == set(
        TrainingRunSummaryResponse.model_fields
    )


# ============================================================
# Optimized training result validation
# ============================================================


@pytest.fixture(scope="module")
def optimized_training_result():

    config = ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": "target",
            },
        },
        "training": {
            "selected_models": [
                "logistic_regression",
                "svm",
            ],
            "optimization": {
                "enabled": True,
                "n_trials": 6,
                "timeout_seconds": 60,
            },
        },
    })

    return train_classification_model(
        dataframe=load_iris(as_frame=True).frame.copy(),
        config=config,
    )


@pytest.fixture
def optimized_run_payload(
    running_payload,
    optimized_training_result,
):

    result = optimized_training_result.to_dict()

    payload = deepcopy(running_payload)

    payload.update(
        status="succeeded",
        configuration_snapshot=result["config"],
        completed_at=payload["started_at"] + timedelta(
            seconds=optimized_training_result.total_duration_seconds
        ),
        best_model_name=result["best_model_name"],
        best_cv_score=result["best_cv_score"],
        selection_result=deepcopy(
            result["selection_result"]
        ),
        evaluation_result=deepcopy(
            result["evaluation_result"]
        ),
        training_metadata=deepcopy({
            field: result[field]
            for field in METADATA_FIELDS
        }),
    )

    return payload


def test_valid_optimized_training_run(
    optimized_run_payload,
    optimized_training_result,
):

    response = TrainingRunResponse.model_validate(
        optimized_run_payload
    )

    assert response.configuration_snapshot.training.optimization.enabled

    assert len(
        response.selection_result.optimization_results
    ) == 2

    assert (
        response.training_metadata.best_model_hyperparameters
        == optimized_training_result.best_model_hyperparameters
    )

    estimator = (
        optimized_training_result.fitted_pipeline.steps[-1][1]
    )

    actual_parameters = estimator.get_params(deep=False)

    for name, value in (
        response.training_metadata.best_model_hyperparameters.items()
    ):
        assert actual_parameters[name] == value


def test_optimized_run_requires_history(
    optimized_run_payload,
):

    optimized_run_payload["selection_result"][
        "optimization_results"
    ] = ()

    with pytest.raises(
        ValidationError,
        match="Optimized runs require optimization history",
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


def test_standard_run_rejects_optimization_history(
    optimized_run_payload,
):

    optimized_run_payload["configuration_snapshot"][
        "training"
    ]["optimization"]["enabled"] = False

    with pytest.raises(
        ValidationError,
        match="Standard runs cannot contain",
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        (
            "requested_trials",
            7,
            "Optimization trial budget does not match",
        ),
        (
            "timeout_seconds",
            90,
            "Optimization timeout does not match",
        ),
    ],
)
def test_optimization_budget_matches_snapshot(
    optimized_run_payload,
    field,
    value,
    message,
):

    history = optimized_run_payload["selection_result"][
        "optimization_results"
    ][0]

    history[field] = value

    with pytest.raises(
        ValidationError,
        match=message,
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


def test_optimization_rejects_incorrect_winning_trial(
    optimized_run_payload,
):

    history = optimized_run_payload["selection_result"][
        "optimization_results"
    ][0]

    original = history["best_trial_number"]

    history["best_trial_number"] = (
        0 if original is None else None
    )

    with pytest.raises(
        ValidationError,
        match="Winning optimization trial number",
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


def test_optimization_rejects_duplicate_trial_numbers(
    optimized_run_payload,
):

    history = optimized_run_payload["selection_result"][
        "optimization_results"
    ][0]

    history["trials"][1]["trial_number"] = 0

    with pytest.raises(
        ValidationError,
        match="Optimization trial numbers must be consecutive",
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


def test_optimization_rejects_invalid_baseline_snapshot(
    optimized_run_payload,
):

    optimized_run_payload["configuration_snapshot"][
        "training"
    ]["hyperparameters"]["logistic_regression"]["C"] = 2.0

    with pytest.raises(
        ValidationError,
        match="Baseline hyperparameters do not match",
    ):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


@pytest.mark.parametrize(
    "invalid_parameters",
    [
        {"C": -1.0},
        {"C": 1.0},
    ],
)
def test_optimization_rejects_invalid_trial_parameters(
    optimized_run_payload,
    invalid_parameters,
):

    history = optimized_run_payload["selection_result"][
        "optimization_results"
    ][0]

    trial = next(
        item
        for item in history["trials"]
        if item["trial_number"] != history["best_trial_number"]
    )

    trial["result"]["hyperparameters"] = invalid_parameters

    with pytest.raises(ValidationError):
        TrainingRunResponse.model_validate(
            optimized_run_payload
        )


def test_historical_run_without_optimization_fields(
    successful_payload,
):

    successful_payload["configuration_snapshot"][
        "training"
    ].pop("optimization", None)

    successful_payload["selection_result"].pop(
        "optimization_results",
        None,
    )

    response = TrainingRunResponse.model_validate(
        successful_payload
    )

    assert not (
        response.configuration_snapshot.training.optimization.enabled
    )

    assert response.selection_result.optimization_results == ()
