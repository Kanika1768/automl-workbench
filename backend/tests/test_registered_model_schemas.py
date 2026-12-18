
from copy import deepcopy
from datetime import datetime, timezone
from uuid import uuid4

import pytest

from pydantic import ValidationError

from app.schemas.registered_model import (
    RegisteredModelSummaryResponse,
    RegisteredModelResponse,
    RegisteredModelListResponse,
)
from sklearn.datasets import load_iris

from app.schemas.training import ExperimentConfig
from app.schemas.training_run import TrainingMetadataResponse
from app.ml_engine.trainer import train_classification_model


# ============================================================
# Fixtures
# ============================================================


@pytest.fixture
def valid_summary_data():
    """Return valid registered model summary metadata."""

    return {
        "id": uuid4(),
        "training_run_id": uuid4(),
        "experiment_id": uuid4(),
        "model_name": "random_forest",
        "version": 1,
        "best_cv_score": 0.95,
        "selection_metric": "f1_macro",
        "artifact_size_bytes": 4096,
        "serialization_format": "joblib",
        "class_labels": ["No", "Yes"],
        "created_at": datetime.now(timezone.utc),
    }


@pytest.fixture
def valid_summary(valid_summary_data):

    return RegisteredModelSummaryResponse.model_validate(
        valid_summary_data
    )


# ============================================================
# Successful summary validation
# ============================================================


def test_valid_model_summary(valid_summary):

    assert valid_summary.model_name == "random_forest"

    assert valid_summary.version == 1

    assert valid_summary.best_cv_score == 0.95

    assert valid_summary.artifact_size_bytes == 4096

    assert valid_summary.class_labels == ["No", "Yes"]

    assert valid_summary.serialization_format == "joblib"


def test_summary_preserves_identifiers(
    valid_summary,
    valid_summary_data,
):

    assert valid_summary.id == valid_summary_data["id"]

    assert (
        valid_summary.training_run_id
        == valid_summary_data["training_run_id"]
    )

    assert (
        valid_summary.experiment_id
        == valid_summary_data["experiment_id"]
    )


def test_summary_preserves_timestamp(
    valid_summary,
    valid_summary_data,
):

    assert (
        valid_summary.created_at
        == valid_summary_data["created_at"]
    )

    assert valid_summary.created_at.utcoffset() is not None


def test_summary_json_roundtrip(valid_summary):

    restored = (
        RegisteredModelSummaryResponse.model_validate_json(
            valid_summary.model_dump_json()
        )
    )

    assert restored == valid_summary


def test_summary_excludes_internal_storage_fields(
    valid_summary,
):

    payload = valid_summary.model_dump()

    forbidden_fields = {
        "artifact_filename",
        "file_path",
        "storage_path",
        "fitted_pipeline",
        "hashed_password",
        "artifact_checksum",
        "dataset_checksum",
    }

    assert forbidden_fields.isdisjoint(payload)


# ============================================================
# Required field validation
# ============================================================


@pytest.mark.parametrize(
    "field_name",
    [
        "id",
        "training_run_id",
        "experiment_id",
        "model_name",
        "version",
        "best_cv_score",
        "selection_metric",
        "artifact_size_bytes",
        "serialization_format",
        "class_labels",
        "created_at",
    ],
)
def test_summary_rejects_missing_required_field(
    valid_summary_data,
    field_name,
):

    valid_summary_data.pop(field_name)

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "field_name",
    [
        "id",
        "training_run_id",
        "experiment_id",
    ],
)
def test_summary_rejects_invalid_uuid(
    valid_summary_data,
    field_name,
):

    valid_summary_data[field_name] = "invalid-uuid"

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "field_name",
    [
        "artifact_filename",
        "file_path",
        "storage_path",
        "user_id",
        "unexpected_field",
    ],
)
def test_summary_rejects_extra_fields(
    valid_summary_data,
    field_name,
):

    valid_summary_data[field_name] = "unexpected"

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Model algorithm validation
# ============================================================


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
def test_summary_accepts_supported_models(
    valid_summary_data,
    model_name,
):

    valid_summary_data["model_name"] = model_name

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.model_name == model_name


@pytest.mark.parametrize(
    "model_name",
    [
        "",
        "xgboost",
        "linear_regression",
        "neural_network",
        "RandomForest",
        None,
        123,
    ],
)
def test_summary_rejects_unsupported_models(
    valid_summary_data,
    model_name,
):

    valid_summary_data["model_name"] = model_name

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Model version validation
# ============================================================


@pytest.mark.parametrize(
    "version",
    [
        1,
        2,
        100,
        2147483647,
    ],
)
def test_summary_accepts_valid_versions(
    valid_summary_data,
    version,
):

    valid_summary_data["version"] = version

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.version == version


@pytest.mark.parametrize(
    "version",
    [
        0,
        -1,
        -100,
        2147483648,
        1.5,
        1.0,
        "1",
        True,
        None,
    ],
)
def test_summary_rejects_invalid_versions(
    valid_summary_data,
    version,
):

    valid_summary_data["version"] = version

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Cross-validation score validation
# ============================================================


@pytest.mark.parametrize(
    "score",
    [
        0.0,
        0.25,
        0.5,
        0.95,
        1.0,
    ],
)
def test_summary_accepts_valid_cv_scores(
    valid_summary_data,
    score,
):

    valid_summary_data["best_cv_score"] = score

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.best_cv_score == score


@pytest.mark.parametrize(
    "score",
    [
        -0.01,
        1.01,
        float("nan"),
        float("inf"),
        float("-inf"),
        None,
    ],
)
def test_summary_rejects_invalid_cv_scores(
    valid_summary_data,
    score,
):

    valid_summary_data["best_cv_score"] = score

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Selection metric validation
# ============================================================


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
def test_summary_accepts_supported_metrics(
    valid_summary_data,
    metric,
):

    valid_summary_data["selection_metric"] = metric

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.selection_metric == metric


@pytest.mark.parametrize(
    "metric",
    [
        "",
        "roc_auc",
        "mean_squared_error",
        "f1_micro",
        "Accuracy",
        None,
    ],
)
def test_summary_rejects_unsupported_metrics(
    valid_summary_data,
    metric,
):

    valid_summary_data["selection_metric"] = metric

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Artifact size validation
# ============================================================


@pytest.mark.parametrize(
    "size",
    [
        1,
        4096,
        200 * 1024 * 1024,
        3 * 1024 * 1024 * 1024,
        9223372036854775807,
    ],
)
def test_summary_accepts_valid_artifact_sizes(
    valid_summary_data,
    size,
):

    valid_summary_data["artifact_size_bytes"] = size

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.artifact_size_bytes == size


@pytest.mark.parametrize(
    "size",
    [
        0,
        -1,
        -4096,
        9223372036854775808,
        1.5,
        4096.0,
        "4096",
        True,
        None,
    ],
)
def test_summary_rejects_invalid_artifact_sizes(
    valid_summary_data,
    size,
):

    valid_summary_data["artifact_size_bytes"] = size

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Serialization format validation
# ============================================================


@pytest.mark.parametrize(
    "serialization_format",
    [
        "",
        "pickle",
        "onnx",
        "pytorch",
        "JOBLIB",
        None,
    ],
)
def test_summary_rejects_unsupported_formats(
    valid_summary_data,
    serialization_format,
):

    valid_summary_data[
        "serialization_format"
    ] = serialization_format

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Class label validation
# ============================================================


@pytest.mark.parametrize(
    "labels",
    [
        [0, 1],
        [0, 1, 2],
        ["No", "Yes"],
        ["setosa", "versicolor", "virginica"],
        [False, True],
        [1.5, 2.5],
        ["0", "1"],
        list(range(100)),
    ],
)
def test_summary_accepts_valid_class_labels(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    result = (
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )
    )

    assert result.class_labels == labels

    assert [
        type(label)
        for label in result.class_labels
    ] == [
        type(label)
        for label in labels
    ]


@pytest.mark.parametrize(
    "labels",
    [
        [],
        [0],
        list(range(101)),
        list(range(200)),
    ],
)
def test_summary_rejects_invalid_class_count(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "labels",
    [
        [0, 0],
        ["Yes", "Yes"],
        [False, False],
        [1.5, 1.5],
        [1, True],
        [0, False],
        [1, 1.0],
    ],
)
def test_summary_rejects_duplicate_class_labels(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "labels",
    [
        ["Yes", 0],
        ["No", True],
        ["class", 1.5],
        [0, "1"],
    ],
)
def test_summary_rejects_mixed_string_labels(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "labels",
    [
        [None, 1],
        [[], 1],
        [{}, 1],
        [b"label", 1],
        [float("nan"), 1],
        [float("inf"), 1],
        [float("-inf"), 1],
    ],
)
def test_summary_rejects_invalid_class_label_values(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "labels",
    [
        None,
        "No,Yes",
        123,
        True,
        {"No": 0, "Yes": 1},
        {0, 1},
    ],
)
def test_summary_rejects_nonarray_class_labels(
    valid_summary_data,
    labels,
):

    valid_summary_data["class_labels"] = labels

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Timestamp validation
# ============================================================


def test_summary_rejects_naive_timestamp(
    valid_summary_data,
):

    valid_summary_data["created_at"] = datetime(
        2026,
        12,
        18,
        12,
        0,
        0,
    )

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


@pytest.mark.parametrize(
    "timestamp",
    [
        "",
        "invalid-timestamp",
        None,
    ],
)
def test_summary_rejects_invalid_timestamp(
    valid_summary_data,
    timestamp,
):

    valid_summary_data["created_at"] = timestamp

    with pytest.raises(ValidationError):
        RegisteredModelSummaryResponse.model_validate(
            valid_summary_data
        )


# ============================================================
# Part B: Detailed registered model response validation
# ============================================================


@pytest.fixture(scope="module")
def actual_training_result():
    """Generate genuine AutoML training results."""

    dataframe = load_iris(as_frame=True).frame.copy()

    config = ExperimentConfig.model_validate(
        {
            "data_preparation": {
                "feature_selection": {
                    "target_column": "target",
                },
                "split": {
                    "test_size": 0.2,
                    "random_state": 42,
                },
            },
            "training": {
                "selected_models": [
                    "random_forest",
                ],
                "selection_metric": "f1_macro",
                "cross_validation": {
                    "n_splits": 3,
                    "random_state": 42,
                },
            },
        }
    )

    return train_classification_model(
        dataframe,
        config,
    )


@pytest.fixture
def valid_detail_data(
    valid_summary_data,
    actual_training_result,
):
    """Construct model metadata from real training results."""

    result = actual_training_result
    payload = result.to_dict()

    training_metadata = {
        name: deepcopy(payload[name])
        for name in TrainingMetadataResponse.model_fields
        if name in payload
    }

    data = deepcopy(valid_summary_data)

    data.update(
        {
            "model_name": result.best_model_name,
            "best_cv_score": result.best_cv_score,
            "selection_metric": (
                result.config.training.selection_metric
            ),
            "class_labels": deepcopy(
                payload["evaluation_result"][
                    "confusion_matrix"
                ]["labels"]
            ),
            "artifact_checksum": "a" * 64,
            "dataset_checksum": "b" * 64,
            "configuration_snapshot": deepcopy(
                payload["config"]
            ),
            "environment_metadata": {
                "python": "3.11",
                "scikit_learn": "test-version",
                "platform": "test-platform",
            },
            "evaluation_result": deepcopy(
                payload["evaluation_result"]
            ),
            "training_metadata": training_metadata,
        }
    )

    return data


@pytest.fixture
def valid_detail(valid_detail_data):

    return RegisteredModelResponse.model_validate(
        valid_detail_data
    )


# ============================================================
# Successful detailed response validation
# ============================================================


def test_valid_registered_model_detail(valid_detail):

    assert valid_detail.model_name == "random_forest"

    assert valid_detail.version == 1

    assert valid_detail.serialization_format == "joblib"

    assert valid_detail.class_labels == [0, 1, 2]


def test_detail_preserves_actual_cv_score(
    valid_detail,
    actual_training_result,
):

    assert (
        valid_detail.best_cv_score
        == actual_training_result.best_cv_score
    )


def test_detail_preserves_configuration(
    valid_detail,
    actual_training_result,
):

    assert (
        valid_detail.configuration_snapshot
        == actual_training_result.config
    )


def test_detail_preserves_evaluation_metrics(
    valid_detail,
    actual_training_result,
):

    expected = (
        actual_training_result.evaluation_result[
            "metrics"
        ]
    )

    assert (
        valid_detail.evaluation_result.metrics.model_dump()
        == expected
    )


def test_detail_preserves_training_sizes(valid_detail):

    metadata = valid_detail.training_metadata

    assert metadata.train_size == 120

    assert metadata.test_size == 30

    assert metadata.total_size == 150

    assert metadata.feature_count == 4

    assert metadata.class_count == 3


def test_detail_preserves_checksums(valid_detail):

    assert valid_detail.artifact_checksum == "a" * 64

    assert valid_detail.dataset_checksum == "b" * 64


def test_detail_json_roundtrip(valid_detail):

    restored = (
        RegisteredModelResponse.model_validate_json(
            valid_detail.model_dump_json()
        )
    )

    assert restored == valid_detail


def test_detail_excludes_internal_storage_fields(
    valid_detail,
):

    forbidden_fields = {
        "artifact_filename",
        "file_path",
        "storage_path",
        "fitted_pipeline",
        "hashed_password",
        "user_id",
    }

    assert forbidden_fields.isdisjoint(
        valid_detail.model_dump()
    )


# ============================================================
# Required detailed response fields
# ============================================================


@pytest.mark.parametrize(
    "field_name",
    [
        "artifact_checksum",
        "dataset_checksum",
        "configuration_snapshot",
        "environment_metadata",
        "evaluation_result",
        "training_metadata",
    ],
)
def test_detail_rejects_missing_required_field(
    valid_detail_data,
    field_name,
):

    valid_detail_data.pop(field_name)

    with pytest.raises(ValidationError):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


@pytest.mark.parametrize(
    "field_name",
    [
        "artifact_filename",
        "file_path",
        "storage_path",
        "fitted_pipeline",
        "unexpected_field",
    ],
)
def test_detail_rejects_extra_fields(
    valid_detail_data,
    field_name,
):

    valid_detail_data[field_name] = "unexpected"

    with pytest.raises(ValidationError):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Checksum validation
# ============================================================


@pytest.mark.parametrize(
    "field_name",
    [
        "artifact_checksum",
        "dataset_checksum",
    ],
)
@pytest.mark.parametrize(
    "checksum",
    [
        "",
        "a" * 63,
        "a" * 65,
        "A" * 64,
        "g" * 64,
        "a" * 63 + " ",
        None,
        123,
    ],
)
def test_detail_rejects_invalid_checksum(
    valid_detail_data,
    field_name,
    checksum,
):

    valid_detail_data[field_name] = checksum

    with pytest.raises(ValidationError):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Environment metadata validation
# ============================================================


@pytest.mark.parametrize(
    "environment",
    [
        {},
        {"": "3.11"},
        {" ": "3.11"},
        {"python": ""},
        {"python": " "},
        {"python": None},
        None,
        [],
        "python",
    ],
)
def test_detail_rejects_invalid_environment(
    valid_detail_data,
    environment,
):

    valid_detail_data[
        "environment_metadata"
    ] = environment

    with pytest.raises(ValidationError):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Model and configuration consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "svm",
    ],
)
def test_detail_rejects_model_not_in_configuration(
    valid_detail_data,
    model_name,
):

    valid_detail_data["model_name"] = model_name

    with pytest.raises(
        ValidationError,
        match="Registered model is not included",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


@pytest.mark.parametrize(
    "metric",
    [
        "accuracy",
        "precision_macro",
        "recall_macro",
        "f1_weighted",
        "balanced_accuracy",
    ],
)
def test_detail_rejects_selection_metric_mismatch(
    valid_detail_data,
    metric,
):

    valid_detail_data["selection_metric"] = metric

    with pytest.raises(
        ValidationError,
        match="Selection metric does not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


def test_detail_rejects_hyperparameter_mismatch(
    valid_detail_data,
):

    valid_detail_data["training_metadata"][
        "best_model_hyperparameters"
    ]["n_estimators"] = 200

    with pytest.raises(
        ValidationError,
        match="Model hyperparameters do not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Class label consistency
# ============================================================


@pytest.mark.parametrize(
    "labels",
    [
        [0, 1],
        [0, 1, 2, 3],
    ],
)
def test_detail_rejects_class_count_mismatch(
    valid_detail_data,
    labels,
):

    valid_detail_data["class_labels"] = labels

    with pytest.raises(
        ValidationError,
        match="Registered class count does not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


@pytest.mark.parametrize(
    "labels",
    [
        [2, 1, 0],
        [0, 1, 3],
        ["setosa", "versicolor", "virginica"],
    ],
)
def test_detail_rejects_class_label_mismatch(
    valid_detail_data,
    labels,
):

    valid_detail_data["class_labels"] = labels

    with pytest.raises(
        ValidationError,
        match="Registered class labels do not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Training and evaluation consistency
# ============================================================


def test_detail_rejects_holdout_size_mismatch(
    valid_detail_data,
):

    metadata = valid_detail_data["training_metadata"]

    metadata["train_size"] = 119

    metadata["test_size"] = 31

    with pytest.raises(
        ValidationError,
        match="Evaluation sample count does not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


def test_detail_rejects_target_column_mismatch(
    valid_detail_data,
):

    valid_detail_data["configuration_snapshot"][
        "data_preparation"
    ]["feature_selection"]["target_column"] = (
        "different_target"
    )

    with pytest.raises(
        ValidationError,
        match="Target column does not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


def test_detail_rejects_excluded_columns_mismatch(
    valid_detail_data,
):

    valid_detail_data["configuration_snapshot"][
        "data_preparation"
    ]["feature_selection"]["excluded_columns"] = [
        "customer_id",
    ]

    with pytest.raises(
        ValidationError,
        match="Excluded columns do not match",
    ):
        RegisteredModelResponse.model_validate(
            valid_detail_data
        )


# ============================================================
# Part C: Model registry pagination and uniqueness
# ============================================================


@pytest.fixture
def make_model_summary(valid_summary_data):
    """Create independent registered model summaries."""

    def create(**overrides):

        data = deepcopy(valid_summary_data)

        data.update(
            {
                "id": uuid4(),
                "training_run_id": uuid4(),
                "experiment_id": uuid4(),
            }
        )

        data.update(overrides)

        return RegisteredModelSummaryResponse.model_validate(
            data
        )

    return create


@pytest.fixture
def valid_list_data(make_model_summary):

    return {
        "models": [
            make_model_summary(),
            make_model_summary(),
        ],
        "total": 2,
        "limit": 20,
        "offset": 0,
    }


# ============================================================
# Successful pagination
# ============================================================


def test_valid_registered_model_list(valid_list_data):

    response = RegisteredModelListResponse.model_validate(
        valid_list_data
    )

    assert len(response.models) == 2
    assert response.total == 2
    assert response.limit == 20
    assert response.offset == 0


def test_empty_model_registry():

    response = RegisteredModelListResponse(
        models=[],
        total=0,
        limit=20,
        offset=0,
    )

    assert response.models == []
    assert response.total == 0


def test_empty_page_beyond_total():

    response = RegisteredModelListResponse(
        models=[],
        total=5,
        limit=20,
        offset=10,
    )

    assert response.models == []
    assert response.total == 5
    assert response.offset == 10


def test_valid_partial_page(make_model_summary):

    response = RegisteredModelListResponse(
        models=[
            make_model_summary(),
            make_model_summary(),
        ],
        total=12,
        limit=5,
        offset=10,
    )

    assert len(response.models) == 2
    assert response.total == 12


def test_valid_full_page(make_model_summary):

    response = RegisteredModelListResponse(
        models=[
            make_model_summary()
            for _ in range(5)
        ],
        total=20,
        limit=5,
        offset=5,
    )

    assert len(response.models) == 5


# ============================================================
# Pagination boundary validation
# ============================================================


@pytest.mark.parametrize(
    "limit",
    [1, 20, 100],
)
def test_accept_valid_page_limits(limit):

    response = RegisteredModelListResponse(
        models=[],
        total=0,
        limit=limit,
        offset=0,
    )

    assert response.limit == limit


@pytest.mark.parametrize(
    "limit",
    [0, -1, 101, 1.5, "20", True, None],
)
def test_reject_invalid_page_limits(
    valid_list_data,
    limit,
):

    valid_list_data["limit"] = limit

    with pytest.raises(ValidationError):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


@pytest.mark.parametrize(
    "offset",
    [-1, 2147483648, 1.5, "0", True, None],
)
def test_reject_invalid_page_offsets(
    valid_list_data,
    offset,
):

    valid_list_data["offset"] = offset

    with pytest.raises(ValidationError):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


@pytest.mark.parametrize(
    "total",
    [-1, 1.5, "2", True, None],
)
def test_reject_invalid_model_totals(
    valid_list_data,
    total,
):

    valid_list_data["total"] = total

    with pytest.raises(ValidationError):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


# ============================================================
# Cross-field pagination consistency
# ============================================================


def test_reject_models_exceeding_page_limit(
    valid_list_data,
):

    valid_list_data["limit"] = 1

    with pytest.raises(
        ValidationError,
        match="Returned models cannot exceed",
    ):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


def test_reject_models_exceeding_available_records(
    valid_list_data,
):

    valid_list_data["total"] = 1

    with pytest.raises(
        ValidationError,
        match="Returned models exceed available records",
    ):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


def test_reject_nonempty_page_beyond_total(
    valid_list_data,
):

    valid_list_data["offset"] = 10

    with pytest.raises(
        ValidationError,
        match="Returned models exceed available records",
    ):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )


# ============================================================
# Registry uniqueness
# ============================================================


def test_reject_duplicate_registered_model_ids(
    make_model_summary,
):

    first = make_model_summary()

    second = make_model_summary(
        id=first.id,
    )

    with pytest.raises(
        ValidationError,
        match="Registered model identifiers must be unique",
    ):
        RegisteredModelListResponse(
            models=[first, second],
            total=2,
            limit=20,
            offset=0,
        )


def test_reject_duplicate_training_run_ids(
    make_model_summary,
):

    first = make_model_summary()

    second = make_model_summary(
        training_run_id=first.training_run_id,
    )

    with pytest.raises(
        ValidationError,
        match="Training run identifiers must be unique",
    ):
        RegisteredModelListResponse(
            models=[first, second],
            total=2,
            limit=20,
            offset=0,
        )


def test_reject_duplicate_experiment_versions(
    make_model_summary,
):

    first = make_model_summary(
        version=1,
    )

    second = make_model_summary(
        experiment_id=first.experiment_id,
        version=1,
    )

    with pytest.raises(
        ValidationError,
        match="Model versions must be unique",
    ):
        RegisteredModelListResponse(
            models=[first, second],
            total=2,
            limit=20,
            offset=0,
        )


def test_accept_multiple_versions_in_same_experiment(
    make_model_summary,
):

    first = make_model_summary(
        version=1,
    )

    second = make_model_summary(
        experiment_id=first.experiment_id,
        version=2,
    )

    response = RegisteredModelListResponse(
        models=[first, second],
        total=2,
        limit=20,
        offset=0,
    )

    assert [
        model.version
        for model in response.models
    ] == [1, 2]


def test_accept_same_version_in_different_experiments(
    make_model_summary,
):

    first = make_model_summary(version=1)
    second = make_model_summary(version=1)

    response = RegisteredModelListResponse(
        models=[first, second],
        total=2,
        limit=20,
        offset=0,
    )

    assert len(response.models) == 2

    assert (
        response.models[0].experiment_id
        != response.models[1].experiment_id
    )


# ============================================================
# Response serialization
# ============================================================


def test_model_list_json_roundtrip(valid_list_data):

    response = RegisteredModelListResponse.model_validate(
        valid_list_data
    )

    restored = RegisteredModelListResponse.model_validate_json(
        response.model_dump_json()
    )

    assert restored == response


def test_model_list_excludes_detailed_fields(valid_detail):

    summary_data = {
        field_name: getattr(valid_detail, field_name)
        for field_name in (
            RegisteredModelSummaryResponse.model_fields
        )
    }

    summary = RegisteredModelSummaryResponse.model_validate(
        summary_data
    )

    response = RegisteredModelListResponse(
        models=[summary],
        total=1,
        limit=20,
        offset=0,
    )

    payload = response.model_dump(mode="json")

    model_payload = payload["models"][0]

    assert set(model_payload) == set(
        RegisteredModelSummaryResponse.model_fields
    )

    forbidden_fields = {
        "artifact_checksum",
        "dataset_checksum",
        "configuration_snapshot",
        "environment_metadata",
        "evaluation_result",
        "training_metadata",
        "artifact_filename",
        "file_path",
        "storage_path",
        "fitted_pipeline",
    }

    assert forbidden_fields.isdisjoint(model_payload)


def test_model_list_rejects_extra_fields(valid_list_data):

    valid_list_data["unexpected_field"] = "unexpected"

    with pytest.raises(ValidationError):
        RegisteredModelListResponse.model_validate(
            valid_list_data
        )
