from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    model_validator,
)

NonNegativeInt = Annotated[int, Field(ge=0)]

PositiveInt = Annotated[int, Field(gt=0)]

Percentage = Annotated[
    FiniteFloat,
    Field(ge=0, le=100),
]

CorrelationCoefficient = Annotated[
    FiniteFloat,
    Field(ge=-1, le=1),
]

FeatureType = Literal[
    "numerical",
    "categorical",
    "boolean",
]

IssueSeverity = Literal[
    "info",
    "warning",
]


class AnalysisSchema(BaseModel):
    """Base schema for analysis responses."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
    )


class DatasetOverview(AnalysisSchema):
    """Overall dataset dimensions and quality statistics."""

    row_count: PositiveInt
    column_count: PositiveInt
    total_cells: PositiveInt

    numerical_columns: NonNegativeInt
    categorical_columns: NonNegativeInt
    boolean_columns: NonNegativeInt

    missing_values: NonNegativeInt
    missing_percentage: Percentage

    duplicate_rows: NonNegativeInt
    duplicate_percentage: Percentage

    memory_usage_bytes: NonNegativeInt

    @model_validator(mode="after")
    def validate_overview(self):
        if self.total_cells != (self.row_count * self.column_count):
            raise ValueError("Total cells must match dataset dimensions.")

        feature_count = (
            self.numerical_columns + self.categorical_columns + self.boolean_columns
        )

        if feature_count != self.column_count:
            raise ValueError("Feature counts must match column count.")

        if self.missing_values > self.total_cells:
            raise ValueError("Missing values cannot exceed total cells.")

        if self.duplicate_rows >= self.row_count:
            raise ValueError("Duplicate rows must be fewer than total rows.")

        return self


class ColumnProfile(AnalysisSchema):
    """Statistical profile of an individual dataset column."""

    name: Annotated[str, Field(min_length=1)]
    dtype: Annotated[str, Field(min_length=1)]

    feature_type: FeatureType

    missing_count: NonNegativeInt
    missing_percentage: Percentage

    non_missing_count: NonNegativeInt

    unique_count: NonNegativeInt
    unique_percentage: Percentage

    non_finite_count: NonNegativeInt

    is_constant: bool
    is_all_missing: bool

    @model_validator(mode="after")
    def validate_profile(self):
        if self.unique_count > self.non_missing_count:
            raise ValueError("Unique count cannot exceed non-missing count.")

        if self.non_finite_count > self.non_missing_count:
            raise ValueError("Non-finite count cannot exceed non-missing count.")

        if self.feature_type != "numerical" and self.non_finite_count != 0:
            raise ValueError("Non-numerical columns cannot report infinite values.")

        if self.is_constant != (self.unique_count == 1):
            raise ValueError("Constant column flag is inconsistent.")

        expected_all_missing = self.missing_count > 0 and self.non_missing_count == 0

        if self.is_all_missing != expected_all_missing:
            raise ValueError("All-missing column flag is inconsistent.")

        return self


class NumericalStatistics(AnalysisSchema):
    """Descriptive statistics for finite numerical observations."""

    column: str

    count: NonNegativeInt

    mean: FiniteFloat | None
    median: FiniteFloat | None

    std: (
        Annotated[
            FiniteFloat,
            Field(ge=0),
        ]
        | None
    )

    variance: (
        Annotated[
            FiniteFloat,
            Field(ge=0),
        ]
        | None
    )

    min: FiniteFloat | None
    max: FiniteFloat | None

    q1: FiniteFloat | None
    q3: FiniteFloat | None

    iqr: (
        Annotated[
            FiniteFloat,
            Field(ge=0),
        ]
        | None
    )

    skewness: FiniteFloat | None
    kurtosis: FiniteFloat | None

    @model_validator(mode="after")
    def validate_statistics(self):
        if self.count == 0:
            statistics = self.model_dump(exclude={"column", "count"})

            if any(value is not None for value in statistics.values()):
                raise ValueError("Empty numerical columns must have null statistics.")

        if self.count > 0:
            if self.min is None or self.max is None:
                raise ValueError("Numerical observations require minimum and maximum.")

        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("Minimum cannot exceed maximum.")

        if self.q1 is not None and self.q3 is not None and self.q1 > self.q3:
            raise ValueError("First quartile cannot exceed third quartile.")

        if self.count < 2:
            if self.std is not None or self.variance is not None:
                raise ValueError("Sample variance requires at least two observations.")

        if self.count < 3 and self.skewness is not None:
            raise ValueError("Skewness requires at least three observations.")

        if self.count < 4 and self.kurtosis is not None:
            raise ValueError("Kurtosis requires at least four observations.")

        return self


class HistogramBin(AnalysisSchema):
    """One interval in a numerical histogram."""

    lower_bound: FiniteFloat
    upper_bound: FiniteFloat
    count: NonNegativeInt

    @model_validator(mode="after")
    def validate_bounds(self):
        if self.lower_bound > self.upper_bound:
            raise ValueError("Histogram lower bound cannot exceed upper bound.")

        return self


class NumericalDistribution(AnalysisSchema):
    """Histogram distribution of a numerical column."""

    column: str

    valid_count: NonNegativeInt

    bins: Annotated[
        list[HistogramBin],
        Field(max_length=50),
    ]

    @model_validator(mode="after")
    def validate_distribution(self):
        total_count = sum(item.count for item in self.bins)

        if total_count != self.valid_count:
            raise ValueError("Histogram counts must match valid observation count.")

        if self.valid_count == 0 and self.bins:
            raise ValueError("Empty numerical distributions cannot contain bins.")

        if self.valid_count > 0 and not self.bins:
            raise ValueError("Numerical distributions require histogram bins.")

        for index, item in enumerate(self.bins):
            if len(self.bins) > 1:
                if item.lower_bound >= item.upper_bound:
                    raise ValueError(
                        "Non-constant histogram bins must have positive width."
                    )

            if index > 0:
                previous = self.bins[index - 1]

                if previous.upper_bound != item.lower_bound:
                    raise ValueError("Histogram bins must be contiguous.")

        return self


class CategoryFrequency(AnalysisSchema):
    """Frequency of an individual categorical value."""

    value: str
    count: PositiveInt
    percentage: Percentage


class CategoricalStatistics(AnalysisSchema):
    """Frequency statistics for categorical and boolean columns."""

    column: str

    feature_type: Literal["categorical", "boolean"]

    non_missing_count: NonNegativeInt
    unique_count: NonNegativeInt

    most_frequent_value: str | None
    most_frequent_count: NonNegativeInt

    categories: Annotated[
        list[CategoryFrequency],
        Field(max_length=50),
    ]

    other_count: NonNegativeInt
    other_percentage: Percentage

    is_truncated: bool

    @model_validator(mode="after")
    def validate_categorical_statistics(self):
        if self.unique_count > self.non_missing_count:
            raise ValueError("Unique count cannot exceed non-missing count.")

        if len(self.categories) > self.unique_count:
            raise ValueError("Displayed categories cannot exceed unique count.")

        displayed_count = sum(category.count for category in self.categories)

        if displayed_count + self.other_count != self.non_missing_count:
            raise ValueError("Category frequencies must match non-missing count.")

        expected_truncation = self.unique_count > len(self.categories)

        if self.is_truncated != expected_truncation:
            raise ValueError("Category truncation flag is inconsistent.")

        if self.is_truncated != (self.other_count > 0):
            raise ValueError("Other category count is inconsistent with truncation.")

        if self.non_missing_count == 0:
            if (
                self.unique_count != 0
                or self.categories
                or self.most_frequent_value is not None
                or self.most_frequent_count != 0
            ):
                raise ValueError("Empty columns cannot contain category frequencies.")

        else:
            if not self.categories:
                raise ValueError("Non-empty categorical columns require frequencies.")

            first_category = self.categories[0]

            if (
                self.most_frequent_value != first_category.value
                or self.most_frequent_count != first_category.count
            ):
                raise ValueError("Most frequent category is inconsistent.")

        for previous, current in zip(
            self.categories,
            self.categories[1:],
        ):
            if previous.count < current.count:
                raise ValueError(
                    "Category frequencies must be sorted in descending order."
                )

        return self


class CorrelationAnalysis(AnalysisSchema):
    """Pearson correlation matrix for numerical features."""

    method: Literal["pearson"]

    columns: list[str]

    matrix: list[list[CorrelationCoefficient | None]]

    @model_validator(mode="after")
    def validate_correlation_matrix(self):
        column_count = len(self.columns)

        if len(set(self.columns)) != column_count:
            raise ValueError("Correlation column names must be unique.")

        if len(self.matrix) != column_count:
            raise ValueError("Correlation matrix row count must match column count.")

        for row in self.matrix:
            if len(row) != column_count:
                raise ValueError("Correlation matrix must be square.")

        for i in range(column_count):
            diagonal = self.matrix[i][i]

            if diagonal is not None and abs(diagonal - 1.0) > 1e-9:
                raise ValueError("Defined self-correlation must equal one.")

            for j in range(i + 1, column_count):
                left = self.matrix[i][j]
                right = self.matrix[j][i]

                if left is None or right is None:
                    if left is not None or right is not None:
                        raise ValueError(
                            "Correlation matrix null values must be symmetric."
                        )

                elif abs(left - right) > 1e-9:
                    raise ValueError("Correlation matrix must be symmetric.")

        return self


class ClassFrequency(AnalysisSchema):
    """Frequency of an individual target class."""

    label: str
    count: PositiveInt
    percentage: Percentage


class TargetAnalysis(AnalysisSchema):
    """Classification suitability and target distribution."""

    target_column: str
    dtype: str
    feature_type: FeatureType

    total_rows: PositiveInt
    valid_count: NonNegativeInt

    missing_count: NonNegativeInt
    missing_percentage: Percentage
    non_finite_count: NonNegativeInt

    class_count: NonNegativeInt

    class_distribution: Annotated[
        list[ClassFrequency],
        Field(max_length=100),
    ]

    distribution_truncated: bool

    other_class_count: NonNegativeInt
    other_sample_count: NonNegativeInt

    majority_class_count: NonNegativeInt
    minority_class_count: NonNegativeInt

    imbalance_ratio: (
        Annotated[
            FiniteFloat,
            Field(ge=1),
        ]
        | None
    )

    is_imbalanced: bool

    majority_baseline_accuracy: Percentage

    is_classification_candidate: bool

    warnings: list[str]
    blockers: list[str]

    @model_validator(mode="after")
    def validate_target_analysis(self):
        accounted_rows = self.valid_count + self.missing_count + self.non_finite_count

        if accounted_rows != self.total_rows:
            raise ValueError("Target observation counts must match total rows.")

        if self.class_count > self.valid_count:
            raise ValueError("Class count cannot exceed valid observations.")

        if len(self.class_distribution) + self.other_class_count != self.class_count:
            raise ValueError("Displayed and remaining classes must match class count.")

        displayed_samples = sum(item.count for item in self.class_distribution)

        if displayed_samples + self.other_sample_count != self.valid_count:
            raise ValueError("Class frequencies must match valid observations.")

        if self.distribution_truncated != (self.other_class_count > 0):
            raise ValueError("Target distribution truncation is inconsistent.")

        if self.distribution_truncated != (self.other_sample_count > 0):
            raise ValueError("Remaining target sample count is inconsistent.")

        if self.class_count == 0:
            if self.majority_class_count != 0 or self.minority_class_count != 0:
                raise ValueError("Empty targets cannot contain class frequencies.")

        else:
            if not self.class_distribution:
                raise ValueError("Non-empty targets require class frequencies.")

            if not (
                1
                <= self.minority_class_count
                <= self.majority_class_count
                <= self.valid_count
            ):
                raise ValueError("Majority and minority class counts are inconsistent.")

            if self.class_distribution[0].count != self.majority_class_count:
                raise ValueError("Majority class frequency is inconsistent.")

            if not self.distribution_truncated:
                if self.class_distribution[-1].count != self.minority_class_count:
                    raise ValueError("Minority class frequency is inconsistent.")

        for previous, current in zip(
            self.class_distribution,
            self.class_distribution[1:],
        ):
            if previous.count < current.count:
                raise ValueError(
                    "Class frequencies must be sorted in descending order."
                )

        if self.class_count < 2:
            if self.imbalance_ratio is not None:
                raise ValueError("Imbalance ratio requires at least two classes.")

            if self.is_imbalanced:
                raise ValueError("Class imbalance requires at least two classes.")

        elif self.imbalance_ratio is None:
            raise ValueError("Multiple target classes require an imbalance ratio.")

        if self.is_classification_candidate != (len(self.blockers) == 0):
            raise ValueError("Classification suitability must match training blockers.")

        return self


class DataQualityIssue(AnalysisSchema):
    """An individual dataset quality finding."""

    code: Annotated[str, Field(min_length=1)]

    severity: IssueSeverity

    column: str | None

    message: Annotated[str, Field(min_length=1)]


class DataQualityReport(AnalysisSchema):
    """Summary of detected dataset quality issues."""

    total_issues: NonNegativeInt
    warning_count: NonNegativeInt
    info_count: NonNegativeInt

    issues: list[DataQualityIssue]

    @model_validator(mode="after")
    def validate_issue_counts(self):
        if self.total_issues != len(self.issues):
            raise ValueError("Total issue count must match reported issues.")

        actual_warnings = sum(issue.severity == "warning" for issue in self.issues)

        actual_info = sum(issue.severity == "info" for issue in self.issues)

        if self.warning_count != actual_warnings:
            raise ValueError("Warning count is inconsistent.")

        if self.info_count != actual_info:
            raise ValueError("Informational issue count is inconsistent.")

        return self


class DatasetAnalysisResponse(AnalysisSchema):
    """Complete exploratory data analysis API response."""

    dataset_id: UUID
    analyzed_at: datetime

    overview: DatasetOverview

    columns: list[ColumnProfile]

    numerical_statistics: list[NumericalStatistics]

    numerical_distributions: list[NumericalDistribution]

    categorical_statistics: list[CategoricalStatistics]

    correlations: CorrelationAnalysis

    data_quality: DataQualityReport

    @model_validator(mode="after")
    def validate_analysis_response(self):
        column_names = [profile.name for profile in self.columns]

        if len(column_names) != self.overview.column_count:
            raise ValueError("Column profiles must match dataset column count.")

        if len(set(column_names)) != len(column_names):
            raise ValueError("Column profiles must have unique names.")

        numerical_columns = [
            profile.name
            for profile in self.columns
            if profile.feature_type == "numerical"
        ]

        categorical_columns = [
            profile.name
            for profile in self.columns
            if profile.feature_type != "numerical"
        ]

        feature_counts = {
            feature_type: sum(
                profile.feature_type == feature_type for profile in self.columns
            )
            for feature_type in (
                "numerical",
                "categorical",
                "boolean",
            )
        }

        if (
            feature_counts["numerical"] != self.overview.numerical_columns
            or feature_counts["categorical"] != self.overview.categorical_columns
            or feature_counts["boolean"] != self.overview.boolean_columns
        ):
            raise ValueError("Column feature types must match dataset overview.")

        if [item.column for item in self.numerical_statistics] != numerical_columns:
            raise ValueError("Numerical statistics must match numerical columns.")

        if [item.column for item in self.numerical_distributions] != numerical_columns:
            raise ValueError("Numerical distributions must match numerical columns.")

        if [item.column for item in self.categorical_statistics] != categorical_columns:
            raise ValueError("Categorical statistics must match categorical columns.")

        if self.correlations.columns != numerical_columns:
            raise ValueError("Correlation columns must match numerical columns.")

        total_missing = 0

        for profile in self.columns:
            if (
                profile.missing_count + profile.non_missing_count
                != self.overview.row_count
            ):
                raise ValueError("Column observation counts must match dataset rows.")

            total_missing += profile.missing_count

        if total_missing != self.overview.missing_values:
            raise ValueError("Column missing counts must match dataset overview.")

        profiles = {profile.name: profile for profile in self.columns}

        for statistics, distribution in zip(
            self.numerical_statistics,
            self.numerical_distributions,
        ):
            profile = profiles[statistics.column]

            expected_count = profile.non_missing_count - profile.non_finite_count

            if (
                statistics.count != expected_count
                or distribution.valid_count != expected_count
            ):
                raise ValueError("Numerical counts must match finite observations.")

        for statistics in self.categorical_statistics:
            profile = profiles[statistics.column]

            if (
                statistics.non_missing_count != profile.non_missing_count
                or statistics.unique_count != profile.unique_count
                or statistics.feature_type != profile.feature_type
            ):
                raise ValueError("Categorical statistics must match column profile.")

        for issue in self.data_quality.issues:
            if issue.column is not None and issue.column not in profiles:
                raise ValueError("Data quality issues must reference existing columns.")

        return self


class TargetAnalysisResponse(TargetAnalysis):
    """Target analysis response for a registered dataset."""

    dataset_id: UUID
    analyzed_at: datetime
