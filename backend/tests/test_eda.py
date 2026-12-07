import json
import math
import warnings

import numpy as np
import pandas as pd
import pytest

from app.ml_engine.eda import (
    safe_float,
    calculate_percentage,
    get_feature_type,
    analyze_overview,
    analyze_columns,
    analyze_numerical_statistics,
    analyze_numerical_distributions,
    analyze_categorical_statistics,
    analyze_correlations,
    analyze_target,
    analyze_data_quality,
    analyze_dataset,
)


@pytest.fixture
def sample_dataframe():
    return pd.DataFrame(
        {
            "age": [25, 30, 30, 40, 45],
            "salary": [50000, 65000, 65000, np.nan, np.inf],
            "department": ["IT", "HR", "HR", "Finance", "IT"],
            "active": [True, False, False, True, True],
            "country": ["India"] * 5,
            "empty": [None] * 5,
        }
    )


@pytest.mark.parametrize(
    "value, expected",
    [
        (10, 10.0),
        (2.5, 2.5),
        (0, 0.0),
        (-5, -5.0),
        (np.nan, None),
        (np.inf, None),
        (-np.inf, None),
        (None, None),
        (pd.NA, None),
    ],
)
def test_safe_float(value, expected):
    assert safe_float(value) == expected


@pytest.mark.parametrize(
    "count, total, expected",
    [
        (1, 4, 25.0),
        (0, 10, 0.0),
        (10, 10, 100.0),
        (0, 0, 0.0),
        (1, 3, 33.33),
    ],
)
def test_calculate_percentage(count, total, expected):
    assert calculate_percentage(count, total) == expected


@pytest.mark.parametrize(
    "values, expected",
    [
        ([1, 2, 3], "numerical"),
        ([1.5, 2.5, 3.5], "numerical"),
        (["A", "B", "C"], "categorical"),
        ([True, False, True], "boolean"),
        ([None, None], "categorical"),
    ],
)
def test_get_feature_type(values, expected):
    assert get_feature_type(pd.Series(values)) == expected


def test_dataset_overview(sample_dataframe):
    result = analyze_overview(sample_dataframe)

    assert result["row_count"] == 5
    assert result["column_count"] == 6
    assert result["total_cells"] == 30

    assert result["numerical_columns"] == 2
    assert result["categorical_columns"] == 3
    assert result["boolean_columns"] == 1

    assert result["missing_values"] == 6
    assert result["missing_percentage"] == 20.0

    assert result["duplicate_rows"] == 1
    assert result["duplicate_percentage"] == 20.0

    assert result["memory_usage_bytes"] > 0


def test_overview_without_missing_values():
    dataframe = pd.DataFrame(
        {
            "age": [20, 30, 40],
            "department": ["IT", "HR", "Finance"],
        }
    )

    result = analyze_overview(dataframe)

    assert result["missing_values"] == 0
    assert result["missing_percentage"] == 0.0
    assert result["duplicate_rows"] == 0


def test_overview_all_duplicate_rows():
    dataframe = pd.DataFrame(
        {
            "value": [10, 10, 10, 10],
        }
    )

    result = analyze_overview(dataframe)

    assert result["duplicate_rows"] == 3
    assert result["duplicate_percentage"] == 75.0


def test_column_profiles(sample_dataframe):
    profiles = {item["name"]: item for item in analyze_columns(sample_dataframe)}

    assert len(profiles) == 6

    assert profiles["age"]["feature_type"] == "numerical"
    assert profiles["age"]["unique_count"] == 4
    assert profiles["age"]["unique_percentage"] == 80.0

    assert profiles["salary"]["missing_count"] == 1
    assert profiles["salary"]["non_finite_count"] == 1
    assert profiles["salary"]["non_missing_count"] == 4

    assert profiles["department"]["unique_count"] == 3

    assert profiles["active"]["feature_type"] == "boolean"

    assert profiles["country"]["is_constant"] is True

    assert profiles["empty"]["is_all_missing"] is True
    assert profiles["empty"]["missing_percentage"] == 100.0
    assert profiles["empty"]["is_constant"] is False


def test_column_profile_with_infinite_values():
    dataframe = pd.DataFrame(
        {
            "value": [1.0, np.inf, -np.inf, np.nan],
        }
    )

    profile = analyze_columns(dataframe)[0]

    assert profile["missing_count"] == 1
    assert profile["non_finite_count"] == 2
    assert profile["non_missing_count"] == 3


def test_column_profile_constant_with_missing_values():
    dataframe = pd.DataFrame(
        {
            "value": [5.0, 5.0, np.nan],
        }
    )

    profile = analyze_columns(dataframe)[0]

    assert profile["is_constant"] is True
    assert profile["is_all_missing"] is False
    assert profile["unique_count"] == 1
    assert profile["missing_count"] == 1


def test_numerical_statistics_known_values():
    dataframe = pd.DataFrame(
        {
            "value": [10, 20, 30, 40, 50],
        }
    )

    result = analyze_numerical_statistics(dataframe)[0]

    assert result["column"] == "value"
    assert result["count"] == 5
    assert result["mean"] == pytest.approx(30.0)
    assert result["median"] == pytest.approx(30.0)
    assert result["std"] == pytest.approx(math.sqrt(250))
    assert result["variance"] == pytest.approx(250.0)
    assert result["min"] == 10.0
    assert result["max"] == 50.0
    assert result["q1"] == pytest.approx(20.0)
    assert result["q3"] == pytest.approx(40.0)
    assert result["iqr"] == pytest.approx(20.0)
    assert result["skewness"] == pytest.approx(0.0)
    assert result["kurtosis"] == pytest.approx(-1.2)


def test_numerical_statistics_excludes_invalid_values():
    dataframe = pd.DataFrame(
        {
            "value": [10.0, 20.0, np.nan, np.inf, -np.inf],
        }
    )

    result = analyze_numerical_statistics(dataframe)[0]

    assert result["count"] == 2
    assert result["mean"] == pytest.approx(15.0)
    assert result["std"] == pytest.approx(math.sqrt(50))
    assert result["variance"] == pytest.approx(50.0)


def test_numerical_statistics_single_observation():
    dataframe = pd.DataFrame(
        {
            "value": [10.0],
        }
    )

    result = analyze_numerical_statistics(dataframe)[0]

    assert result["count"] == 1
    assert result["mean"] == 10.0
    assert result["std"] is None
    assert result["variance"] is None
    assert result["skewness"] is None
    assert result["kurtosis"] is None


def test_numerical_statistics_constant_column():
    dataframe = pd.DataFrame(
        {
            "value": [5.0] * 5,
        }
    )

    result = analyze_numerical_statistics(dataframe)[0]

    assert result["mean"] == 5.0
    assert result["std"] == 0.0
    assert result["variance"] == 0.0
    assert result["iqr"] == 0.0
    assert result["skewness"] is None
    assert result["kurtosis"] is None


@pytest.mark.parametrize(
    "values",
    [
        [np.nan, np.nan],
        [np.inf, -np.inf],
        [np.nan, np.inf, -np.inf],
    ],
)
def test_numerical_statistics_no_finite_values(values):
    dataframe = pd.DataFrame({"value": values})

    result = analyze_numerical_statistics(dataframe)[0]

    assert result["count"] == 0

    for key, value in result.items():
        if key not in {"column", "count"}:
            assert value is None


def test_numerical_statistics_extremely_large_values():
    dataframe = pd.DataFrame(
        {
            "value": [-1e308, 0.0, 1e308],
        }
    )

    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)

        result = analyze_numerical_statistics(dataframe)[0]

    assert math.isclose(
        result["std"],
        1e308,
        rel_tol=1e-12,
    )

    assert result["variance"] is None
    assert result["mean"] == 0.0

    json.dumps(result, allow_nan=False)


def test_numerical_statistics_extremely_small_values():
    dataframe = pd.DataFrame(
        {
            "value": [-1e-300, 0.0, 1e-300],
        }
    )

    result = analyze_numerical_statistics(dataframe)[0]

    assert math.isclose(
        result["std"],
        1e-300,
        rel_tol=1e-12,
        abs_tol=0.0,
    )

    assert result["std"] > 0

    json.dumps(result, allow_nan=False)


def test_numerical_statistics_excludes_non_numeric_columns():
    dataframe = pd.DataFrame(
        {
            "age": [20, 30, 40],
            "name": ["A", "B", "C"],
            "active": [True, False, True],
        }
    )

    result = analyze_numerical_statistics(dataframe)

    assert len(result) == 1
    assert result[0]["column"] == "age"


def test_histogram_known_distribution():
    dataframe = pd.DataFrame(
        {
            "value": [0, 1, 2, 3, 4],
        }
    )

    result = analyze_numerical_distributions(
        dataframe,
        bins=2,
    )[0]

    assert result["valid_count"] == 5
    assert len(result["bins"]) == 2

    assert result["bins"][0]["lower_bound"] == 0.0
    assert result["bins"][0]["upper_bound"] == 2.0
    assert result["bins"][0]["count"] == 2

    assert result["bins"][1]["lower_bound"] == 2.0
    assert result["bins"][1]["upper_bound"] == 4.0
    assert result["bins"][1]["count"] == 3


def test_histogram_constant_values():
    dataframe = pd.DataFrame(
        {
            "value": [5.0] * 5,
        }
    )

    result = analyze_numerical_distributions(dataframe)[0]

    assert result["valid_count"] == 5

    assert result["bins"] == [
        {
            "lower_bound": 5.0,
            "upper_bound": 5.0,
            "count": 5,
        }
    ]


def test_histogram_single_observation():
    dataframe = pd.DataFrame(
        {
            "value": [10.0],
        }
    )

    result = analyze_numerical_distributions(dataframe)[0]

    assert result["valid_count"] == 1
    assert len(result["bins"]) == 1
    assert result["bins"][0]["count"] == 1


@pytest.mark.parametrize(
    "values",
    [
        [np.nan, np.nan],
        [np.inf, -np.inf],
        [np.nan, np.inf, -np.inf],
    ],
)
def test_histogram_no_finite_values(values):
    dataframe = pd.DataFrame({"value": values})

    result = analyze_numerical_distributions(dataframe)[0]

    assert result["valid_count"] == 0
    assert result["bins"] == []


def test_histogram_excludes_invalid_values():
    dataframe = pd.DataFrame(
        {
            "value": [10.0, 20.0, np.nan, np.inf, -np.inf],
        }
    )

    result = analyze_numerical_distributions(dataframe)[0]

    assert result["valid_count"] == 2

    assert sum(item["count"] for item in result["bins"]) == 2


@pytest.mark.parametrize(
    "values",
    [
        [-1e308, 0.0, 1e308],
        [-1e-300, 0.0, 1e-300],
        [-50.0, -40.0, -30.0, -20.0, -10.0],
        [
            1.0,
            np.nextafter(1.0, 2.0),
            np.nextafter(1.0, 0.0),
        ],
    ],
)
def test_histogram_numerical_edge_cases(values):
    dataframe = pd.DataFrame({"value": values})

    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)

        result = analyze_numerical_distributions(
            dataframe,
            bins=10,
        )[0]

    assert result["valid_count"] == len(values)

    assert 1 <= len(result["bins"]) <= 10

    assert sum(item["count"] for item in result["bins"]) == len(values)

    assert all(item["lower_bound"] < item["upper_bound"] for item in result["bins"])

    assert result["bins"][0]["lower_bound"] == min(values)
    assert result["bins"][-1]["upper_bound"] == max(values)

    json.dumps(result, allow_nan=False)


@pytest.mark.parametrize("bins", [-1, 0, 51, 100])
def test_histogram_invalid_bin_count(bins):
    dataframe = pd.DataFrame(
        {
            "value": [1, 2, 3],
        }
    )

    with pytest.raises(
        ValueError,
        match="Histogram bins must be between 1 and 50",
    ):
        analyze_numerical_distributions(
            dataframe,
            bins=bins,
        )


def test_histogram_excludes_non_numeric_columns():
    dataframe = pd.DataFrame(
        {
            "name": ["A", "B", "C"],
            "active": [True, False, True],
        }
    )

    assert analyze_numerical_distributions(dataframe) == []


def test_categorical_statistics_known_distribution():
    dataframe = pd.DataFrame(
        {
            "department": ["IT", "IT", "IT", "HR", "Finance"],
        }
    )

    result = analyze_categorical_statistics(dataframe)[0]

    assert result["column"] == "department"
    assert result["feature_type"] == "categorical"
    assert result["non_missing_count"] == 5
    assert result["unique_count"] == 3
    assert result["most_frequent_value"] == "IT"
    assert result["most_frequent_count"] == 3

    assert result["categories"][0] == {
        "value": "IT",
        "count": 3,
        "percentage": 60.0,
    }

    assert result["other_count"] == 0
    assert result["is_truncated"] is False


def test_categorical_statistics_truncation():
    dataframe = pd.DataFrame(
        {
            "category": ["A", "A", "A", "B", "B", "C"],
        }
    )

    result = analyze_categorical_statistics(
        dataframe,
        top_n=2,
    )[0]

    assert len(result["categories"]) == 2
    assert result["unique_count"] == 3
    assert result["other_count"] == 1
    assert result["other_percentage"] == 16.67
    assert result["is_truncated"] is True


def test_categorical_statistics_missing_values():
    dataframe = pd.DataFrame(
        {
            "category": ["A", "A", "B", None],
        }
    )

    result = analyze_categorical_statistics(dataframe)[0]

    assert result["non_missing_count"] == 3
    assert result["unique_count"] == 2
    assert result["categories"][0]["percentage"] == 66.67


def test_categorical_statistics_all_missing():
    dataframe = pd.DataFrame(
        {
            "category": [None, None, None],
        }
    )

    result = analyze_categorical_statistics(dataframe)[0]

    assert result["non_missing_count"] == 0
    assert result["unique_count"] == 0
    assert result["most_frequent_value"] is None
    assert result["most_frequent_count"] == 0
    assert result["categories"] == []
    assert result["other_count"] == 0


def test_categorical_statistics_boolean_values():
    dataframe = pd.DataFrame(
        {
            "active": [True, True, False],
        }
    )

    result = analyze_categorical_statistics(dataframe)[0]

    assert result["feature_type"] == "boolean"
    assert result["unique_count"] == 2
    assert result["most_frequent_value"] == "True"
    assert result["most_frequent_count"] == 2


def test_categorical_statistics_excludes_numeric_columns():
    dataframe = pd.DataFrame(
        {
            "age": [20, 30, 40],
        }
    )

    assert analyze_categorical_statistics(dataframe) == []


@pytest.mark.parametrize("top_n", [-1, 0, 51, 100])
def test_categorical_statistics_invalid_limit(top_n):
    dataframe = pd.DataFrame(
        {
            "category": ["A", "B"],
        }
    )

    with pytest.raises(
        ValueError,
        match="Top category count must be between 1 and 50",
    ):
        analyze_categorical_statistics(
            dataframe,
            top_n=top_n,
        )


def test_perfect_positive_correlation():
    dataframe = pd.DataFrame(
        {
            "x": [1, 2, 3, 4, 5],
            "y": [2, 4, 6, 8, 10],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["method"] == "pearson"
    assert result["columns"] == ["x", "y"]
    assert result["matrix"][0][1] == pytest.approx(1.0)
    assert result["matrix"][1][0] == pytest.approx(1.0)


def test_perfect_negative_correlation():
    dataframe = pd.DataFrame(
        {
            "x": [1, 2, 3, 4, 5],
            "y": [5, 4, 3, 2, 1],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] == pytest.approx(-1.0)


def test_zero_correlation():
    dataframe = pd.DataFrame(
        {
            "x": [-1, 0, 1],
            "y": [1, -2, 1],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] == pytest.approx(0.0)


def test_correlation_constant_column():
    dataframe = pd.DataFrame(
        {
            "x": [1, 2, 3],
            "constant": [5, 5, 5],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] is None
    assert result["matrix"][1][0] is None
    assert result["matrix"][1][1] is None


def test_correlation_missing_and_infinite_values():
    dataframe = pd.DataFrame(
        {
            "x": [1.0, 2.0, 3.0, np.nan, np.inf],
            "y": [2.0, 4.0, 6.0, 8.0, 10.0],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] == pytest.approx(1.0)

    json.dumps(result, allow_nan=False)


def test_correlation_insufficient_observations():
    dataframe = pd.DataFrame(
        {
            "x": [1.0, np.nan],
            "y": [2.0, 4.0],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] is None


def test_correlation_without_numeric_columns():
    dataframe = pd.DataFrame(
        {
            "category": ["A", "B"],
            "active": [True, False],
        }
    )

    assert analyze_correlations(dataframe) == {
        "method": "pearson",
        "columns": [],
        "matrix": [],
    }


def test_correlation_extreme_values():
    dataframe = pd.DataFrame(
        {
            "x": [-1e308, 0.0, 1e308],
            "y": [-1e-300, 0.0, 1e-300],
        }
    )

    result = analyze_correlations(dataframe)

    assert result["matrix"][0][1] == pytest.approx(1.0)

    json.dumps(result, allow_nan=False)


def test_target_imbalanced_distribution():
    dataframe = pd.DataFrame(
        {
            "feature": list(range(10)),
            "target": ["No"] * 8 + ["Yes"] * 2,
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["total_rows"] == 10
    assert result["valid_count"] == 10
    assert result["class_count"] == 2
    assert result["majority_class_count"] == 8
    assert result["minority_class_count"] == 2
    assert result["imbalance_ratio"] == 4.0
    assert result["is_imbalanced"] is True
    assert result["majority_baseline_accuracy"] == 80.0
    assert result["is_classification_candidate"] is True
    assert result["blockers"] == []


def test_target_balanced_distribution():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": ["A", "A", "B", "B"],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["imbalance_ratio"] == 1.0
    assert result["is_imbalanced"] is False
    assert result["majority_baseline_accuracy"] == 50.0
    assert result["is_classification_candidate"] is True


@pytest.mark.parametrize(
    "labels",
    [
        [0, 0, 1, 1],
        [0.0, 0.0, 1.0, 1.0],
        ["A", "A", "B", "B"],
        [True, True, False, False],
    ],
)
def test_supported_classification_targets(labels):
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": labels,
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["class_count"] == 2
    assert result["is_classification_candidate"] is True


def test_continuous_target_rejected():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": [1.5, 1.5, 2.7, 2.7],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["is_classification_candidate"] is False

    assert any("Non-integer numerical" in blocker for blocker in result["blockers"])


def test_single_class_target_rejected():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": ["A"] * 4,
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["class_count"] == 1
    assert result["is_classification_candidate"] is False
    assert result["imbalance_ratio"] is None


def test_target_missing_values():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4, 5],
            "target": ["A", "A", "B", "B", None],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["missing_count"] == 1
    assert result["missing_percentage"] == 20.0
    assert result["valid_count"] == 4
    assert result["is_classification_candidate"] is False


def test_target_non_finite_values():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4, 5],
            "target": [0.0, 0.0, 1.0, 1.0, np.inf],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["non_finite_count"] == 1
    assert result["valid_count"] == 4
    assert result["is_classification_candidate"] is False


def test_target_rare_class_rejected():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": ["A", "A", "A", "B"],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["minority_class_count"] == 1
    assert result["is_classification_candidate"] is False


def test_target_without_input_features():
    dataframe = pd.DataFrame(
        {
            "target": ["A", "A", "B", "B"],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["is_classification_candidate"] is False

    assert any("input feature" in blocker for blocker in result["blockers"])


def test_target_exceeds_class_limit():
    dataframe = pd.DataFrame(
        {
            "feature": list(range(202)),
            "target": np.repeat(np.arange(101), 2),
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["class_count"] == 101
    assert result["distribution_truncated"] is True
    assert len(result["class_distribution"]) == 100
    assert result["other_class_count"] == 1
    assert result["other_sample_count"] == 2
    assert result["is_classification_candidate"] is False


def test_target_all_missing():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3],
            "target": [None, None, None],
        }
    )

    result = analyze_target(dataframe, "target")

    assert result["valid_count"] == 0
    assert result["class_count"] == 0
    assert result["class_distribution"] == []
    assert result["imbalance_ratio"] is None
    assert result["is_classification_candidate"] is False


def test_invalid_target_column():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3],
        }
    )

    with pytest.raises(
        ValueError,
        match="Target column does not exist",
    ):
        analyze_target(dataframe, "unknown")


def test_data_quality_detects_known_issues():
    dataframe = pd.DataFrame(
        {
            "customer_id": list(range(10)),
            "salary": [10000] * 5 + [None] * 5,
            "country": ["India"] * 10,
            "empty": [None] * 10,
        }
    )

    result = analyze_data_quality(dataframe)

    codes = {issue["code"] for issue in result["issues"]}

    assert "SMALL_DATASET" in codes
    assert "POTENTIAL_IDENTIFIER" in codes
    assert "HIGH_MISSING_VALUES" in codes
    assert "CONSTANT_COLUMN" in codes
    assert "ALL_MISSING" in codes


def test_data_quality_duplicate_rows():
    dataframe = pd.DataFrame(
        {
            "value": [1, 1, 2, 3],
        }
    )

    result = analyze_data_quality(dataframe)

    assert any(issue["code"] == "DUPLICATE_ROWS" for issue in result["issues"])


def test_data_quality_non_finite_values():
    dataframe = pd.DataFrame(
        {
            "value": [1.0, np.inf, -np.inf],
        }
    )

    result = analyze_data_quality(dataframe)

    assert any(issue["code"] == "NON_FINITE_VALUES" for issue in result["issues"])


def test_data_quality_high_cardinality():
    dataframe = pd.DataFrame(
        {
            "category": [f"category_{i}" for i in range(60)],
        }
    )

    result = analyze_data_quality(dataframe)

    assert any(issue["code"] == "HIGH_CARDINALITY" for issue in result["issues"])


def test_data_quality_low_missing_percentage():
    dataframe = pd.DataFrame(
        {
            "value": [1, 2, 3, 4, None],
        }
    )

    result = analyze_data_quality(dataframe)

    assert any(
        issue["code"] == "MISSING_VALUES" and issue["severity"] == "info"
        for issue in result["issues"]
    )


def test_data_quality_clean_dataset():
    dataframe = pd.DataFrame(
        {
            "feature": list(range(100)),
            "target": ["A", "B"] * 50,
        }
    )

    result = analyze_data_quality(dataframe)

    assert result["total_issues"] == 0
    assert result["warning_count"] == 0
    assert result["info_count"] == 0
    assert result["issues"] == []


def test_data_quality_issue_counts(sample_dataframe):
    result = analyze_data_quality(sample_dataframe)

    assert result["total_issues"] == len(result["issues"])

    assert result["total_issues"] == (result["warning_count"] + result["info_count"])


def test_complete_eda_report_structure(sample_dataframe):
    result = analyze_dataset(sample_dataframe)

    assert set(result) == {
        "overview",
        "columns",
        "numerical_statistics",
        "numerical_distributions",
        "categorical_statistics",
        "correlations",
        "data_quality",
    }

    assert result["overview"]["row_count"] == 5
    assert len(result["columns"]) == 6
    assert len(result["numerical_statistics"]) == 2
    assert len(result["numerical_distributions"]) == 2
    assert len(result["categorical_statistics"]) == 4


def test_complete_eda_report_json_serialization(sample_dataframe):
    result = analyze_dataset(sample_dataframe)

    serialized = json.dumps(
        result,
        allow_nan=False,
    )

    assert isinstance(serialized, str)


def test_target_report_json_serialization():
    dataframe = pd.DataFrame(
        {
            "feature": [1, 2, 3, 4],
            "target": ["A", "A", "B", "B"],
        }
    )

    result = analyze_target(dataframe, "target")

    json.dumps(result, allow_nan=False)


def test_eda_preserves_original_dataframe(sample_dataframe):
    original = sample_dataframe.copy(deep=True)

    analyze_dataset(sample_dataframe)

    analyze_target(sample_dataframe, "department")

    pd.testing.assert_frame_equal(
        sample_dataframe,
        original,
    )


def test_complete_report_data_quality_consistency(sample_dataframe):
    result = analyze_dataset(sample_dataframe)

    assert result["data_quality"] == analyze_data_quality(sample_dataframe)


def test_complete_report_custom_limits():
    dataframe = pd.DataFrame(
        {
            "value": [1, 2, 3, 4, 5],
            "category": ["A", "A", "B", "C", "D"],
        }
    )

    result = analyze_dataset(
        dataframe,
        bins=3,
        top_n=2,
    )

    assert len(result["numerical_distributions"][0]["bins"]) == 3

    assert len(result["categorical_statistics"][0]["categories"]) == 2


@pytest.mark.parametrize(
    "dataframe",
    [
        pd.DataFrame(),
        pd.DataFrame({"value": []}),
    ],
)
def test_empty_dataset_rejected(dataframe):
    with pytest.raises(
        ValueError,
        match="Dataset must contain rows and columns",
    ):
        analyze_dataset(dataframe)


def test_duplicate_column_names_rejected():
    dataframe = pd.DataFrame(
        [[1, 2], [3, 4]],
        columns=["value", "value"],
    )

    with pytest.raises(
        ValueError,
        match="Dataset column names must be unique",
    ):
        analyze_dataset(dataframe)
