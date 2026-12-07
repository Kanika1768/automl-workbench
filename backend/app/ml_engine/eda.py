import math

from typing import Any

import numpy as np
import pandas as pd

from pandas.api.types import is_numeric_dtype, is_bool_dtype

MAX_CLASSIFICATION_CLASSES = 100

CLASS_IMBALANCE_THRESHOLD = 3.0

HIGH_MISSING_THRESHOLD = 50.0

HIGH_CARDINALITY_THRESHOLD = 50

IDENTIFIER_UNIQUENESS_THRESHOLD = 95.0


def safe_float(value: Any) -> float | None:
    """Convert a numerical value into a JSON-safe float."""

    if pd.isna(value):
        return None

    result = float(value)

    if not math.isfinite(result):
        return None

    return result


def calculate_percentage(count: int, total: int) -> float:
    """Calculate a percentage safely."""

    if total == 0:
        return 0.0

    return round((count / total) * 100, 2)


def get_feature_type(series: pd.Series) -> str:
    """Identify the analytical type of a feature."""

    if is_bool_dtype(series.dtype):
        return "boolean"

    if is_numeric_dtype(series.dtype):
        return "numerical"

    return "categorical"


def analyze_overview(dataframe: pd.DataFrame) -> dict[str, Any]:
    """Generate an overview of the dataset."""

    row_count, column_count = dataframe.shape

    feature_types = {"numerical": 0, "categorical": 0, "boolean": 0}

    for column in dataframe.columns:

        feature_type = get_feature_type(dataframe[column])

        feature_types[feature_type] += 1

    missing_count = int(dataframe.isna().sum().sum())

    duplicate_count = int(dataframe.duplicated().sum())

    total_cells = row_count * column_count

    return {
        "row_count": row_count,
        "column_count": column_count,
        "total_cells": total_cells,
        "numerical_columns": feature_types["numerical"],
        "categorical_columns": feature_types["categorical"],
        "boolean_columns": feature_types["boolean"],
        "missing_values": missing_count,
        "missing_percentage": calculate_percentage(missing_count, total_cells),
        "duplicate_rows": duplicate_count,
        "duplicate_percentage": calculate_percentage(duplicate_count, row_count),
        "memory_usage_bytes": int(dataframe.memory_usage(index=True, deep=True).sum()),
    }


def analyze_columns(dataframe: pd.DataFrame) -> list[dict[str, Any]]:
    """Generate a profile of every dataset column."""

    profiles = []

    row_count = len(dataframe)

    for column in dataframe.columns:

        series = dataframe[column]

        feature_type = get_feature_type(series)

        missing_count = int(series.isna().sum())

        unique_count = int(series.nunique(dropna=True))

        non_finite_count = 0

        if feature_type == "numerical":

            values = series.dropna().to_numpy(dtype=np.float64)

            non_finite_count = int((~np.isfinite(values)).sum())

        profiles.append(
            {
                "name": column,
                "dtype": str(series.dtype),
                "feature_type": feature_type,
                "missing_count": missing_count,
                "missing_percentage": calculate_percentage(missing_count, row_count),
                "non_missing_count": (row_count - missing_count),
                "unique_count": unique_count,
                "unique_percentage": calculate_percentage(
                    unique_count, row_count - missing_count
                ),
                "non_finite_count": non_finite_count,
                "is_constant": unique_count == 1,
                "is_all_missing": (row_count > 0 and missing_count == row_count),
            }
        )

    return profiles


def get_finite_numeric_values(series: pd.Series) -> pd.Series:
    """Return numerical values excluding missing and infinite values."""

    values = series.dropna().astype("float64")

    return values[np.isfinite(values)]


def analyze_numerical_statistics(dataframe: pd.DataFrame) -> list[dict[str, Any]]:
    """Calculate numerically stable descriptive statistics."""

    statistics = []

    for column in dataframe.columns:

        series = dataframe[column]

        if get_feature_type(series) != "numerical":
            continue

        values = get_finite_numeric_values(series)
        count = len(values)

        result = {
            "column": column,
            "count": count,
            "mean": None,
            "median": None,
            "std": None,
            "variance": None,
            "min": None,
            "max": None,
            "q1": None,
            "q3": None,
            "iqr": None,
            "skewness": None,
            "kurtosis": None,
        }

        if count == 0:
            statistics.append(result)
            continue

        minimum = float(values.min())
        maximum = float(values.max())

        scale = max(abs(minimum), abs(maximum))

        if scale == 0:
            scale = 1.0

        scaled_values = values / scale

        def rescale(value):
            normalized = safe_float(value)

            if normalized is None:
                return None

            return safe_float(normalized * scale)

        q1 = scaled_values.quantile(0.25)
        q3 = scaled_values.quantile(0.75)

        std = rescale(scaled_values.std(ddof=1))

        variance = None

        if std is not None:
            variance = safe_float(std * std)

        is_constant = minimum == maximum

        result.update(
            {
                "mean": rescale(scaled_values.mean()),
                "median": rescale(scaled_values.median()),
                "std": std,
                "variance": variance,
                "min": minimum,
                "max": maximum,
                "q1": rescale(q1),
                "q3": rescale(q3),
                "iqr": rescale(q3 - q1),
                "skewness": (
                    safe_float(scaled_values.skew())
                    if count >= 3 and not is_constant
                    else None
                ),
                "kurtosis": (
                    safe_float(scaled_values.kurt())
                    if count >= 4 and not is_constant
                    else None
                ),
            }
        )

        statistics.append(result)

    return statistics


def analyze_numerical_distributions(
    dataframe: pd.DataFrame, bins: int = 10
) -> list[dict[str, Any]]:
    """Generate robust histogram data for numerical features."""

    if not 1 <= bins <= 50:
        raise ValueError("Histogram bins must be between 1 and 50.")

    distributions = []

    for column in dataframe.columns:

        series = dataframe[column]

        if get_feature_type(series) != "numerical":
            continue

        values = get_finite_numeric_values(series)

        histogram = []

        if not values.empty:

            minimum = float(values.min())
            maximum = float(values.max())

            if minimum == maximum:

                histogram.append(
                    {
                        "lower_bound": minimum,
                        "upper_bound": maximum,
                        "count": len(values),
                    }
                )

            else:

                scale = max(abs(minimum), abs(maximum))

                scaled_min = minimum / scale
                scaled_max = maximum / scale

                # Construct candidate boundaries
                # in a normalized numerical range.
                scaled_edges = np.linspace(scaled_min, scaled_max, num=bins + 1)

                # Restore original units.
                edges = scaled_edges * scale

                # Preserve the exact observed endpoints.
                edges[0] = minimum
                edges[-1] = maximum

                # Remove duplicate boundaries caused
                # by floating-point precision limits.
                edges = np.unique(edges)

                counts, edges = np.histogram(values.to_numpy(), bins=edges)

                for index, count in enumerate(counts):

                    histogram.append(
                        {
                            "lower_bound": float(edges[index]),
                            "upper_bound": float(edges[index + 1]),
                            "count": int(count),
                        }
                    )

        distributions.append(
            {"column": column, "valid_count": len(values), "bins": histogram}
        )

    return distributions


def analyze_categorical_statistics(
    dataframe: pd.DataFrame, top_n: int = 10
) -> list[dict[str, Any]]:
    """Calculate bounded categorical frequency distributions."""

    if not 1 <= top_n <= 50:
        raise ValueError("Top category count must be between 1 and 50.")

    statistics = []

    for column in dataframe.columns:

        series = dataframe[column]

        feature_type = get_feature_type(series)

        if feature_type == "numerical":
            continue

        values = series.dropna()

        frequencies = values.value_counts()

        total = len(values)

        categories = []

        for value, count in frequencies.head(top_n).items():

            categories.append(
                {
                    "value": str(value),
                    "count": int(count),
                    "percentage": calculate_percentage(int(count), total),
                }
            )

        displayed_count = sum(item["count"] for item in categories)

        other_count = total - displayed_count

        statistics.append(
            {
                "column": column,
                "feature_type": feature_type,
                "non_missing_count": total,
                "unique_count": int(values.nunique()),
                "most_frequent_value": (categories[0]["value"] if categories else None),
                "most_frequent_count": (categories[0]["count"] if categories else 0),
                "categories": categories,
                "other_count": other_count,
                "other_percentage": calculate_percentage(other_count, total),
                "is_truncated": (len(frequencies) > top_n),
            }
        )

    return statistics


def analyze_correlations(dataframe: pd.DataFrame) -> dict[str, Any]:
    """Calculate Pearson correlations between numerical features."""

    numerical_columns = [
        column
        for column in dataframe.columns
        if get_feature_type(dataframe[column]) == "numerical"
    ]

    if not numerical_columns:

        return {"method": "pearson", "columns": [], "matrix": []}

    numerical_data = (
        dataframe[numerical_columns]
        .astype("float64")
        .replace([np.inf, -np.inf], np.nan)
    )

    # Rescale columns to reduce numerical overflow
    # during correlation calculations.
    scales = numerical_data.abs().max()

    scales = scales.where(scales.notna() & (scales != 0), 1.0)

    numerical_data = numerical_data.div(scales, axis="columns")

    correlation = numerical_data.corr(method="pearson", min_periods=2)

    matrix = [[safe_float(value) for value in row] for row in correlation.to_numpy()]

    return {"method": "pearson", "columns": numerical_columns, "matrix": matrix}


def analyze_target(dataframe: pd.DataFrame, target_column: str) -> dict[str, Any]:
    """Analyze a selected classification target."""

    if target_column not in dataframe.columns:
        raise ValueError("Target column does not exist.")

    series = dataframe[target_column]

    total_rows = len(series)

    missing_count = int(series.isna().sum())

    values = series.dropna()

    non_finite_count = 0

    if get_feature_type(series) == "numerical":

        finite_mask = np.isfinite(values.to_numpy(dtype=np.float64))

        non_finite_count = int((~finite_mask).sum())

        values = values[finite_mask]

    valid_count = len(values)

    frequencies = values.value_counts()

    class_count = len(frequencies)

    distribution = []

    warnings = []

    blockers = []

    # Support integer-valued numerical labels,
    # boolean labels and categorical labels.
    if get_feature_type(series) == "numerical" and not values.empty:
        numeric_values = values.to_numpy(dtype=np.float64)

        if not np.all(numeric_values == np.trunc(numeric_values)):
            blockers.append(
                "Non-integer numerical target labels "
                "are not supported for classification."
            )

    if missing_count > 0:

        warnings.append("Target contains missing values.")

        blockers.append("Missing target labels must be resolved " "before training.")

    if non_finite_count > 0:

        blockers.append("Target contains non-finite values.")

    if dataframe.shape[1] < 2:

        blockers.append("At least one input feature is required.")

    if class_count < 2:

        blockers.append(
            "Classification requires at least " "two distinct target classes."
        )

    if class_count > MAX_CLASSIFICATION_CLASSES:

        blockers.append("Target exceeds the supported " "classification class limit.")

    for label, count in frequencies.head(MAX_CLASSIFICATION_CLASSES).items():

        distribution.append(
            {
                "label": str(label),
                "count": int(count),
                "percentage": calculate_percentage(int(count), valid_count),
            }
        )

    majority_count = int(frequencies.max()) if class_count > 0 else 0

    minority_count = int(frequencies.min()) if class_count > 0 else 0

    imbalance_ratio = None

    if class_count >= 2:

        imbalance_ratio = round(majority_count / minority_count, 4)

    is_imbalanced = (
        imbalance_ratio is not None and imbalance_ratio >= CLASS_IMBALANCE_THRESHOLD
    )

    if is_imbalanced:

        warnings.append("Target classes are imbalanced.")

    if class_count >= 2 and minority_count < 2:

        blockers.append(
            "Every class must contain at least " "two samples for a stratified split."
        )

    displayed_count = sum(item["count"] for item in distribution)

    return {
        "target_column": target_column,
        "dtype": str(series.dtype),
        "feature_type": get_feature_type(series),
        "total_rows": total_rows,
        "valid_count": valid_count,
        "missing_count": missing_count,
        "missing_percentage": calculate_percentage(missing_count, total_rows),
        "non_finite_count": non_finite_count,
        "class_count": class_count,
        "class_distribution": distribution,
        "distribution_truncated": (class_count > MAX_CLASSIFICATION_CLASSES),
        "other_class_count": (class_count - len(distribution)),
        "other_sample_count": (valid_count - displayed_count),
        "majority_class_count": majority_count,
        "minority_class_count": minority_count,
        "imbalance_ratio": imbalance_ratio,
        "is_imbalanced": is_imbalanced,
        "majority_baseline_accuracy": (
            calculate_percentage(majority_count, valid_count)
        ),
        "is_classification_candidate": (len(blockers) == 0),
        "warnings": warnings,
        "blockers": blockers,
    }


def analyze_data_quality(
    dataframe: pd.DataFrame,
    *,
    profiles: list[dict[str, Any]] | None = None,
    overview: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Identify potential dataset quality problems."""

    if profiles is None:
        profiles = analyze_columns(dataframe)

    if overview is None:
        overview = analyze_overview(dataframe)

    issues = []

    def add_issue(
        code: str, severity: str, message: str, column: str | None = None
    ) -> None:

        issues.append(
            {"code": code, "severity": severity, "column": column, "message": message}
        )

    if overview["duplicate_rows"] > 0:

        add_issue(
            code="DUPLICATE_ROWS",
            severity="warning",
            message=(
                f"Dataset contains " f"{overview['duplicate_rows']} " f"duplicate rows."
            ),
        )

    if overview["row_count"] < 30:

        add_issue(
            code="SMALL_DATASET",
            severity="warning",
            message=(
                "Dataset contains fewer than "
                "30 samples. Model evaluation "
                "may be unreliable."
            ),
        )

    for profile in profiles:

        column = profile["name"]

        if profile["is_all_missing"]:

            add_issue(
                code="ALL_MISSING",
                severity="warning",
                column=column,
                message=("Column contains only " "missing values."),
            )

            continue

        if profile["missing_count"] > 0:

            if profile["missing_percentage"] >= HIGH_MISSING_THRESHOLD:

                add_issue(
                    code="HIGH_MISSING_VALUES",
                    severity="warning",
                    column=column,
                    message=(
                        f"Column contains "
                        f"{profile['missing_percentage']}% "
                        f"missing values."
                    ),
                )

            else:

                add_issue(
                    code="MISSING_VALUES",
                    severity="info",
                    column=column,
                    message=(
                        f"Column contains "
                        f"{profile['missing_count']} "
                        f"missing values."
                    ),
                )

        if profile["non_finite_count"] > 0:

            add_issue(
                code="NON_FINITE_VALUES",
                severity="warning",
                column=column,
                message=(
                    f"Column contains "
                    f"{profile['non_finite_count']} "
                    f"infinite values."
                ),
            )

        if profile["is_constant"]:

            add_issue(
                code="CONSTANT_COLUMN",
                severity="warning",
                column=column,
                message=("Column contains only one " "distinct non-missing value."),
            )

        if (
            profile["feature_type"] == "categorical"
            and profile["unique_count"] > HIGH_CARDINALITY_THRESHOLD
        ):

            add_issue(
                code="HIGH_CARDINALITY",
                severity="warning",
                column=column,
                message=(
                    f"Column contains "
                    f"{profile['unique_count']} "
                    f"distinct categories."
                ),
            )

        normalized_name = column.lower().strip().replace(" ", "_").replace("-", "_")

        identifier_like_name = (
            normalized_name in {"id", "uuid", "identifier", "index"}
            or normalized_name.endswith("_id")
            or normalized_name.startswith("id_")
        )

        if (
            identifier_like_name
            and profile["non_missing_count"] >= 2
            and profile["unique_percentage"] >= IDENTIFIER_UNIQUENESS_THRESHOLD
        ):

            add_issue(
                code="POTENTIAL_IDENTIFIER",
                severity="warning",
                column=column,
                message=(
                    "Column appears to contain "
                    "record identifiers. Review "
                    "before using it for training."
                ),
            )

    return {
        "total_issues": len(issues),
        "warning_count": sum(issue["severity"] == "warning" for issue in issues),
        "info_count": sum(issue["severity"] == "info" for issue in issues),
        "issues": issues,
    }


def analyze_dataset(
    dataframe: pd.DataFrame, bins: int = 10, top_n: int = 10
) -> dict[str, Any]:
    """Generate a complete exploratory data analysis report."""

    if dataframe.empty:
        raise ValueError("Dataset must contain rows and columns.")

    if not dataframe.columns.is_unique:
        raise ValueError("Dataset column names must be unique.")

    overview = analyze_overview(dataframe)
    profiles = analyze_columns(dataframe)

    return {
        "overview": overview,
        "columns": profiles,
        "numerical_statistics": (analyze_numerical_statistics(dataframe)),
        "numerical_distributions": (
            analyze_numerical_distributions(dataframe, bins=bins)
        ),
        "categorical_statistics": (
            analyze_categorical_statistics(dataframe, top_n=top_n)
        ),
        "correlations": analyze_correlations(dataframe),
        "data_quality": analyze_data_quality(
            dataframe, profiles=profiles, overview=overview
        ),
    }
