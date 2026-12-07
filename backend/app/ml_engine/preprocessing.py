import numpy as np
import pandas as pd

from sklearn.base import BaseEstimator
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import (
    FunctionTransformer,
    StandardScaler,
    MinMaxScaler,
    RobustScaler,
    OneHotEncoder,
)

from app.ml_engine.data_splitter import FeatureSchema
from app.schemas.preprocessing import PreprocessingConfig

MAX_CATEGORIES_PER_FEATURE = 100


class PreprocessingError(ValueError):
    """Raised when feature preprocessing cannot be configured."""


def normalize_numerical_values(
    features: pd.DataFrame,
) -> np.ndarray:
    """Convert numerical features to floats and normalize missing values."""

    try:
        values = features.to_numpy(
            dtype=np.float64,
            na_value=np.nan,
            copy=True,
        )

    except (ValueError, TypeError, OverflowError) as exc:
        raise PreprocessingError("Numerical features contain invalid values.") from exc

    values[~np.isfinite(values)] = np.nan

    return values


def normalize_categorical_values(
    features: pd.DataFrame,
) -> np.ndarray:
    """Normalize categorical and boolean values for encoding."""

    values = features.to_numpy(
        dtype=object,
        copy=True,
    )

    missing_mask = pd.isna(values)

    for row, column in np.ndindex(values.shape):
        if missing_mask[row, column]:
            values[row, column] = np.nan
        else:
            values[row, column] = str(values[row, column])

    return values


def build_numerical_pipeline(
    config: PreprocessingConfig,
) -> Pipeline:
    """Construct an unfitted numerical preprocessing pipeline."""

    steps = [
        (
            "normalize",
            FunctionTransformer(
                normalize_numerical_values,
                validate=False,
                feature_names_out="one-to-one",
            ),
        ),
        (
            "imputer",
            SimpleImputer(
                strategy=config.numerical_imputation,
                keep_empty_features=True,
            ),
        ),
    ]

    if config.numerical_scaling == "standard":
        steps.append(("scaler", StandardScaler()))

    elif config.numerical_scaling == "minmax":
        steps.append(("scaler", MinMaxScaler()))

    elif config.numerical_scaling == "robust":
        steps.append(("scaler", RobustScaler()))

    elif config.numerical_scaling == "none":
        steps.append(("scaler", "passthrough"))

    else:
        raise PreprocessingError("Unsupported numerical scaling strategy.")

    return Pipeline(steps=steps)


def build_categorical_pipeline(
    config: PreprocessingConfig,
) -> Pipeline:
    """Construct an unfitted categorical preprocessing pipeline."""

    imputer = SimpleImputer(
        strategy=config.categorical_imputation,
        fill_value=config.categorical_fill_value,
        keep_empty_features=True,
    )

    encoder = OneHotEncoder(
        handle_unknown="infrequent_if_exist",
        max_categories=MAX_CATEGORIES_PER_FEATURE,
        sparse_output=True,
        dtype=np.float64,
    )

    return Pipeline(
        steps=[
            (
                "normalize",
                FunctionTransformer(
                    normalize_categorical_values,
                    validate=False,
                    feature_names_out="one-to-one",
                ),
            ),
            ("imputer", imputer),
            (
                "normalize_imputed",
                FunctionTransformer(
                    normalize_imputed_categories,
                    validate=False,
                    feature_names_out="one-to-one",
                ),
            ),
            ("encoder", encoder),
        ]
    )


def normalize_imputed_categories(
    features: np.ndarray,
) -> np.ndarray:
    """Ensure consistent string types after categorical imputation."""

    return np.asarray(
        features,
        dtype=str,
    )


def validate_feature_schema(
    schema: FeatureSchema,
) -> None:
    """Validate feature group consistency."""

    feature_columns = schema.feature_columns

    if not feature_columns:
        raise PreprocessingError("At least one feature is required.")

    if len(feature_columns) != len(set(feature_columns)):
        raise PreprocessingError("Feature columns must be unique.")

    grouped_columns = (
        schema.numerical_columns + schema.categorical_columns + schema.boolean_columns
    )

    if len(grouped_columns) != len(set(grouped_columns)):
        raise PreprocessingError("Feature groups must not overlap.")

    if set(grouped_columns) != set(feature_columns):
        raise PreprocessingError("Feature groups must match the selected features.")


def build_preprocessor(
    schema: FeatureSchema,
    config: PreprocessingConfig,
) -> ColumnTransformer:
    """Construct an unfitted preprocessing transformer."""

    validate_feature_schema(schema)

    transformers = []

    if schema.numerical_columns:
        transformers.append(
            (
                "numerical",
                build_numerical_pipeline(config),
                list(schema.numerical_columns),
            )
        )

    categorical_columns = schema.categorical_columns + schema.boolean_columns

    if categorical_columns:
        transformers.append(
            (
                "categorical",
                build_categorical_pipeline(config),
                list(categorical_columns),
            )
        )

    return ColumnTransformer(
        transformers=transformers,
        remainder="drop",
        sparse_threshold=1.0,
        verbose_feature_names_out=True,
    )


def build_model_pipeline(
    estimator: BaseEstimator,
    schema: FeatureSchema,
    config: PreprocessingConfig,
) -> Pipeline:
    """Combine unfitted preprocessing and a model estimator."""

    return Pipeline(
        steps=[
            (
                "preprocessor",
                build_preprocessor(
                    schema=schema,
                    config=config,
                ),
            ),
            ("model", estimator),
        ]
    )
