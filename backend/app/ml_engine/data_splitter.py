from dataclasses import dataclass
from math import ceil

import numpy as np
import pandas as pd

from pandas.api.types import (
    is_bool_dtype,
    is_numeric_dtype,
    is_complex_dtype,
    is_string_dtype,
    is_object_dtype,
)

from sklearn.model_selection import train_test_split
from sklearn.utils.multiclass import type_of_target

from app.schemas.preprocessing import (
    DataPreparationConfig,
    FeatureSelectionConfig,
    DataSplitConfig,
)

MAX_CLASSIFICATION_CLASSES = 100


class DataPreparationError(ValueError):
    """Raised when a dataset cannot be prepared for classification."""


@dataclass(frozen=True)
class FeatureSchema:
    """Describes the selected raw input features."""

    feature_columns: tuple[str, ...]
    numerical_columns: tuple[str, ...]
    categorical_columns: tuple[str, ...]
    boolean_columns: tuple[str, ...]


@dataclass(frozen=True)
class PreparedData:
    """Contains the training and holdout data partitions."""

    X_train: pd.DataFrame
    X_test: pd.DataFrame

    y_train: pd.Series
    y_test: pd.Series

    feature_schema: FeatureSchema

    target_column: str
    excluded_columns: tuple[str, ...]

    class_labels: tuple

    config: DataPreparationConfig

    @property
    def train_size(self) -> int:
        return len(self.X_train)

    @property
    def test_size(self) -> int:
        return len(self.X_test)

    @property
    def total_size(self) -> int:
        return self.train_size + self.test_size

    @property
    def feature_count(self) -> int:
        return len(self.feature_schema.feature_columns)

    @property
    def class_count(self) -> int:
        return len(self.class_labels)


def validate_dataframe(
    dataframe: pd.DataFrame,
) -> None:
    """Validate the basic dataset structure."""

    if not isinstance(dataframe, pd.DataFrame):
        raise DataPreparationError("Input must be a pandas DataFrame.")

    if dataframe.empty:
        raise DataPreparationError("Dataset cannot be empty.")

    if not dataframe.index.is_unique:
        raise DataPreparationError("Dataset contains duplicate row indices.")

    if dataframe.columns.has_duplicates:
        raise DataPreparationError("Dataset contains duplicate column names.")

    if any(
        not isinstance(column, str) or not column.strip()
        for column in dataframe.columns
    ):
        raise DataPreparationError("Dataset column names must be non-empty strings.")


def validate_target(
    target: pd.Series,
) -> tuple:
    """Validate a target for binary or multiclass classification."""

    if target.empty:
        raise DataPreparationError("Target column cannot be empty.")

    if target.isna().any():
        raise DataPreparationError("Target column contains missing values.")

    if is_complex_dtype(target.dtype):
        raise DataPreparationError("Complex target values are not supported.")

    if is_numeric_dtype(target.dtype):
        if not np.isfinite(target.to_numpy(dtype=np.float64)).all():
            raise DataPreparationError("Target column contains non-finite values.")

    try:
        target_type = type_of_target(target)

    except (ValueError, TypeError) as exc:
        raise DataPreparationError(
            "Target column contains unsupported values."
        ) from exc

    if target_type not in {"binary", "multiclass"}:
        raise DataPreparationError(
            "Target must represent binary or multiclass classification."
        )

    class_counts = target.value_counts()
    class_counts = class_counts[class_counts > 0]

    class_count = len(class_counts)

    if class_count < 2:
        raise DataPreparationError("Target must contain at least two classes.")

    if class_count > MAX_CLASSIFICATION_CLASSES:
        raise DataPreparationError(
            f"Target cannot contain more than " f"{MAX_CLASSIFICATION_CLASSES} classes."
        )

    if class_counts.min() < 2:
        raise DataPreparationError(
            "Every target class must contain at least two samples."
        )

    return tuple(target.unique().tolist())


def select_features(
    dataframe: pd.DataFrame,
    config: FeatureSelectionConfig,
) -> tuple[pd.DataFrame, pd.Series]:
    """Separate the target from explicitly selected features."""

    validate_dataframe(dataframe)

    target_column = config.target_column

    if target_column not in dataframe.columns:
        raise DataPreparationError("Target column does not exist.")

    unknown_exclusions = [
        column for column in config.excluded_columns if column not in dataframe.columns
    ]

    if unknown_exclusions:
        raise DataPreparationError(
            f"Excluded columns do not exist: " f"{', '.join(unknown_exclusions)}."
        )

    excluded = set(config.excluded_columns)
    excluded.add(target_column)

    feature_columns = [column for column in dataframe.columns if column not in excluded]

    if not feature_columns:
        raise DataPreparationError("At least one feature column is required.")

    X = dataframe.loc[:, feature_columns].copy()
    y = dataframe.loc[:, target_column].copy()

    return X, y


def identify_feature_types(
    features: pd.DataFrame,
) -> FeatureSchema:
    """Identify feature groups from their pandas data types."""

    validate_dataframe(features)

    numerical_columns = []
    categorical_columns = []
    boolean_columns = []

    for column in features.columns:
        dtype = features[column].dtype

        if is_bool_dtype(dtype):
            boolean_columns.append(column)

        elif is_complex_dtype(dtype):
            raise DataPreparationError(f"Complex feature '{column}' is not supported.")

        elif is_numeric_dtype(dtype):
            numerical_columns.append(column)

        elif (
            is_string_dtype(dtype)
            or is_object_dtype(dtype)
            or isinstance(dtype, pd.CategoricalDtype)
        ):
            categorical_columns.append(column)

        else:
            raise DataPreparationError(
                f"Feature '{column}' has an unsupported data type."
            )

    return FeatureSchema(
        feature_columns=tuple(features.columns),
        numerical_columns=tuple(numerical_columns),
        categorical_columns=tuple(categorical_columns),
        boolean_columns=tuple(boolean_columns),
    )


def validate_split_feasibility(
    target: pd.Series,
    config: DataSplitConfig,
) -> None:
    """Verify that both partitions can accommodate every class."""

    validate_target(target)

    total_samples = len(target)

    class_count = target.nunique()

    test_samples = ceil(total_samples * config.test_size)

    train_samples = total_samples - test_samples

    if test_samples < class_count:
        raise DataPreparationError(
            "Test partition is too small to contain every class. "
            "Increase the test size or provide more samples."
        )

    if train_samples < class_count:
        raise DataPreparationError(
            "Training partition is too small to contain every class. "
            "Decrease the test size or provide more samples."
        )


def prepare_classification_data(
    dataframe: pd.DataFrame,
    config: DataPreparationConfig,
) -> PreparedData:
    """Prepare reproducible training and holdout partitions."""

    X, y = select_features(
        dataframe=dataframe,
        config=config.feature_selection,
    )

    class_labels = validate_target(y)

    validate_split_feasibility(
        target=y,
        config=config.split,
    )

    try:
        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=config.split.test_size,
            random_state=config.split.random_state,
            shuffle=True,
            stratify=y,
        )

    except (ValueError, TypeError) as exc:
        raise DataPreparationError("Stratified train-test splitting failed.") from exc

    expected_classes = set(class_labels)

    if set(y_train.unique()) != expected_classes:
        raise DataPreparationError(
            "Training partition does not contain every target class."
        )

    if set(y_test.unique()) != expected_classes:
        raise DataPreparationError(
            "Test partition does not contain every target class. "
            "Adjust the test size or provide more samples."
        )

    feature_schema = identify_feature_types(X_train)

    return PreparedData(
        X_train=X_train,
        X_test=X_test,
        y_train=y_train,
        y_test=y_test,
        feature_schema=feature_schema,
        target_column=config.feature_selection.target_column,
        excluded_columns=config.feature_selection.excluded_columns,
        class_labels=class_labels,
        config=config,
    )
