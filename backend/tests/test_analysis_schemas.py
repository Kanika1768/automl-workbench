import json

from datetime import datetime, timezone
from uuid import uuid4

import numpy as np
import pandas as pd
import pytest

from pydantic import ValidationError

from app.ml_engine.eda import (
    analyze_dataset,
    analyze_target,
)

from app.schemas.analysis import (
    DatasetAnalysisResponse,
    TargetAnalysisResponse,
    CorrelationAnalysis,
)


@pytest.fixture
def sample_dataframe():
    return pd.DataFrame(
        {
            "age": [20, 30, 40, 50, 60, 70],
            "salary": [
                30000,
                40000,
                50000,
                np.nan,
                np.inf,
                80000,
            ],
            "department": [
                "IT",
                "HR",
                "IT",
                "Finance",
                "IT",
                "HR",
            ],
            "active": [
                True,
                False,
                True,
                False,
                True,
                False,
            ],
            "constant": [10] * 6,
            "empty": [None] * 6,
            "churn": ["No"] * 4 + ["Yes"] * 2,
        }
    )


@pytest.fixture
def analysis_payload(sample_dataframe):
    return {
        "dataset_id": uuid4(),
        "analyzed_at": datetime.now(timezone.utc),
        **analyze_dataset(sample_dataframe),
    }


@pytest.fixture
def target_payload(sample_dataframe):
    return {
        "dataset_id": uuid4(),
        "analyzed_at": datetime.now(timezone.utc),
        **analyze_target(sample_dataframe, "churn"),
    }


def test_valid_dataset_analysis_response(analysis_payload):
    response = DatasetAnalysisResponse.model_validate(analysis_payload)

    assert response.dataset_id == analysis_payload["dataset_id"]
    assert response.overview.row_count == 6
    assert response.overview.column_count == 7
    assert len(response.columns) == 7


def test_dataset_analysis_json_serialization(analysis_payload):
    response = DatasetAnalysisResponse.model_validate(analysis_payload)

    serialized = json.dumps(
        response.model_dump(mode="json"),
        allow_nan=False,
    )

    restored = DatasetAnalysisResponse.model_validate_json(serialized)

    assert restored == response


def test_valid_target_analysis_response(target_payload):
    response = TargetAnalysisResponse.model_validate(target_payload)

    assert response.class_count == 2
    assert response.valid_count == 6
    assert response.majority_class_count == 4
    assert response.minority_class_count == 2
    assert response.imbalance_ratio == 2.0
    assert response.is_imbalanced is False
    assert response.is_classification_candidate is True


def test_target_analysis_json_serialization(target_payload):
    response = TargetAnalysisResponse.model_validate(target_payload)

    serialized = json.dumps(
        response.model_dump(mode="json"),
        allow_nan=False,
    )

    restored = TargetAnalysisResponse.model_validate_json(serialized)

    assert restored == response


def test_blocked_target_response(sample_dataframe):
    response = TargetAnalysisResponse.model_validate(
        {
            "dataset_id": uuid4(),
            "analyzed_at": datetime.now(timezone.utc),
            **analyze_target(sample_dataframe, "constant"),
        }
    )

    assert response.class_count == 1
    assert response.is_classification_candidate is False
    assert response.blockers


@pytest.mark.parametrize(
    "field,value",
    [
        ("row_count", 0),
        ("total_cells", 999),
        ("missing_percentage", 101),
        ("missing_values", -1),
        ("numerical_columns", 999),
    ],
)
def test_invalid_overview_rejected(
    analysis_payload,
    field,
    value,
):
    analysis_payload["overview"][field] = value

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_unknown_response_field_rejected(analysis_payload):
    analysis_payload["unexpected_field"] = "invalid"

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_duplicate_column_profiles_rejected(analysis_payload):
    analysis_payload["columns"][1]["name"] = analysis_payload["columns"][0]["name"]

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_inconsistent_column_counts_rejected(analysis_payload):
    analysis_payload["columns"][0]["non_missing_count"] += 1

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


@pytest.mark.parametrize(
    "invalid_value",
    [float("nan"), float("inf"), float("-inf")],
)
def test_non_finite_statistics_rejected(
    analysis_payload,
    invalid_value,
):
    analysis_payload["numerical_statistics"][0]["mean"] = invalid_value

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_inconsistent_histogram_counts_rejected(analysis_payload):
    analysis_payload["numerical_distributions"][0]["bins"][0]["count"] += 1

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_inconsistent_category_counts_rejected(analysis_payload):
    analysis_payload["categorical_statistics"][0]["categories"][0]["count"] += 1

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_inconsistent_quality_counts_rejected(analysis_payload):
    analysis_payload["data_quality"]["total_issues"] += 1

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


def test_missing_numerical_statistics_rejected(analysis_payload):
    analysis_payload["numerical_statistics"].pop()

    with pytest.raises(ValidationError):
        DatasetAnalysisResponse.model_validate(analysis_payload)


@pytest.mark.parametrize(
    "matrix",
    [
        [[1.0, 0.5]],
        [[1.0, 0.5], [0.5]],
        [[1.0, 1.5], [1.5, 1.0]],
        [[1.0, 0.5], [0.8, 1.0]],
        [[0.5, 0.2], [0.2, 1.0]],
        [[1.0, None], [0.5, 1.0]],
    ],
)
def test_invalid_correlation_matrix_rejected(matrix):
    with pytest.raises(ValidationError):
        CorrelationAnalysis.model_validate(
            {
                "method": "pearson",
                "columns": ["age", "salary"],
                "matrix": matrix,
            }
        )


def test_correlation_rounding_tolerance():
    response = CorrelationAnalysis.model_validate(
        {
            "method": "pearson",
            "columns": ["age", "salary"],
            "matrix": [
                [1.0, 0.9999999999999999],
                [1.0, 1.0],
            ],
        }
    )

    assert len(response.matrix) == 2


@pytest.mark.parametrize(
    "field,value",
    [
        ("total_rows", 999),
        ("class_count", 999),
        ("majority_class_count", 999),
        ("minority_class_count", 0),
        ("imbalance_ratio", 0.5),
        ("majority_baseline_accuracy", 101),
        ("distribution_truncated", True),
        ("is_classification_candidate", False),
    ],
)
def test_invalid_target_response_rejected(
    target_payload,
    field,
    value,
):
    target_payload[field] = value

    with pytest.raises(ValidationError):
        TargetAnalysisResponse.model_validate(target_payload)


def test_inconsistent_target_frequencies_rejected(target_payload):
    target_payload["class_distribution"][0]["count"] += 1

    with pytest.raises(ValidationError):
        TargetAnalysisResponse.model_validate(target_payload)
