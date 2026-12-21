
import math

from dataclasses import dataclass
from time import perf_counter

import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC

from app.ml_engine.evaluator import (
    normalize_class_label,
    safe_metric,
)

from app.ml_engine.model_registry import (
    get_model_metadata,
)

from app.schemas.prediction import (
    MAX_BATCH_SIZE,
    FeatureRecord,
    ModelInputSchemaResponse,
    ClassProbabilityResponse,
    PredictionResult,
    class_label_exists,
    class_label_sequences_match,
    validate_raw_feature_record,
)

from app.utils.model_storage import (
    validate_fitted_pipeline,
    InvalidModelPipelineError,
)


# ============================================================
# Inference exceptions
# ============================================================


class PredictionError(RuntimeError):
    """Base exception for model inference failures."""


class InvalidPredictionInputError(PredictionError):
    """Raised when prediction inputs are invalid."""


class IncompatibleModelError(PredictionError):
    """Raised when a pipeline does not match its metadata."""


class PredictionExecutionError(PredictionError):
    """Raised when inference cannot be completed."""


# ============================================================
# Supported estimator types
# ============================================================


ESTIMATOR_TYPES = {
    "logistic_regression": LogisticRegression,
    "knn": KNeighborsClassifier,
    "decision_tree": DecisionTreeClassifier,
    "random_forest": RandomForestClassifier,
    "svm": SVC,
}


# ============================================================
# Internal inference result
# ============================================================


@dataclass(frozen=True)
class InferenceResult:
    """Validated results produced by a fitted pipeline."""

    predictions: tuple[PredictionResult, ...]

    prediction_duration_seconds: float

    @property
    def prediction_count(self) -> int:
        return len(self.predictions)


# ============================================================
# Feature value validation
# ============================================================


def validate_feature_value(
    value,
    feature_name: str,
    feature_type: str,
    record_index: int,
):
    """Validate one raw value against its training feature type."""

    if value is None:
        return None

    if feature_type == "numerical":

        if type(value) not in (int, float):
            raise InvalidPredictionInputError(
                f"Record {record_index}: feature "
                f"'{feature_name}' must be numerical or null."
            )

        try:
            numerical_value = float(value)

        except (ValueError, TypeError, OverflowError):
            raise InvalidPredictionInputError(
                f"Record {record_index}: feature "
                f"'{feature_name}' contains an invalid number."
            ) from None

        if not math.isfinite(numerical_value):
            raise InvalidPredictionInputError(
                f"Record {record_index}: feature "
                f"'{feature_name}' must be finite."
            )

        return numerical_value

    if feature_type == "categorical":

        if type(value) is not str:
            raise InvalidPredictionInputError(
                f"Record {record_index}: feature "
                f"'{feature_name}' must be a string or null."
            )

        return value

    if feature_type == "boolean":

        if type(value) is not bool:
            raise InvalidPredictionInputError(
                f"Record {record_index}: feature "
                f"'{feature_name}' must be boolean or null."
            )

        return value

    raise IncompatibleModelError(
        "The model contains an unsupported feature type."
    )


# ============================================================
# Prediction record validation
# ============================================================


def validate_prediction_record(
    record: FeatureRecord,
    input_schema: ModelInputSchemaResponse,
    record_index: int = 0,
) -> dict:
    """Validate one record and preserve training feature order."""

    try:
        validate_raw_feature_record(record)

    except ValueError as exc:
        raise InvalidPredictionInputError(
            f"Record {record_index}: {exc}"
        ) from None

    expected_names = [
        feature.name
        for feature in input_schema.features
    ]

    expected_set = set(expected_names)

    actual_set = set(record)

    missing_features = [
        name
        for name in expected_names
        if name not in actual_set
    ]

    unexpected_features = (
        actual_set - expected_set
    )

    if missing_features:
        raise InvalidPredictionInputError(
            f"Record {record_index}: missing required features: "
            f"{', '.join(missing_features)}."
        )

    if unexpected_features:
        raise InvalidPredictionInputError(
            f"Record {record_index}: unexpected input features."
        )

    validated_record = {}

    for feature in input_schema.features:

        validated_record[feature.name] = (
            validate_feature_value(
                value=record[feature.name],
                feature_name=feature.name,
                feature_type=feature.feature_type,
                record_index=record_index,
            )
        )

    return validated_record


# ============================================================
# Prediction DataFrame construction
# ============================================================


def build_prediction_dataframe(
    records: list[FeatureRecord],
    input_schema: ModelInputSchemaResponse,
) -> pd.DataFrame:
    """Construct raw inference data in the original feature order."""

    if not isinstance(records, list):
        raise InvalidPredictionInputError(
            "Prediction records must be provided as a list."
        )

    if not 1 <= len(records) <= MAX_BATCH_SIZE:
        raise InvalidPredictionInputError(
            "Invalid prediction batch size."
        )

    validated_records = [
        validate_prediction_record(
            record=record,
            input_schema=input_schema,
            record_index=index,
        )
        for index, record in enumerate(records)
    ]

    columns = {}

    for feature in input_schema.features:

        values = [
            record[feature.name]
            for record in validated_records
        ]

        if feature.feature_type == "numerical":

            columns[feature.name] = pd.Series(
                values,
                dtype="float64",
            )

        else:

            columns[feature.name] = pd.Series(
                values,
                dtype=object,
            )

    return pd.DataFrame(
        columns,
        columns=list(
            input_schema.feature_schema.feature_columns
        ),
    )


# ============================================================
# Fitted pipeline compatibility
# ============================================================


def validate_pipeline_compatibility(
    pipeline: Pipeline,
    input_schema: ModelInputSchemaResponse,
) -> None:
    """Verify that a fitted pipeline matches registered metadata."""

    try:
        validate_fitted_pipeline(pipeline)

    except InvalidModelPipelineError:
        raise IncompatibleModelError(
            "The stored model is not a valid fitted pipeline."
        ) from None

    preprocessor = pipeline.named_steps["preprocessor"]

    estimator = pipeline.named_steps["model"]

    if not isinstance(preprocessor, ColumnTransformer):
        raise IncompatibleModelError(
            "The stored preprocessing transformer is incompatible."
        )

    expected_estimator = ESTIMATOR_TYPES.get(
        input_schema.model_name
    )

    if (
        expected_estimator is None
        or type(estimator) is not expected_estimator
    ):
        raise IncompatibleModelError(
            "The stored estimator does not match "
            "the registered algorithm."
        )

    # Verify original input feature names and order.

    fitted_features = getattr(
        pipeline,
        "feature_names_in_",
        None,
    )

    expected_features = list(
        input_schema.feature_schema.feature_columns
    )

    if (
        fitted_features is None
        or list(fitted_features) != expected_features
    ):
        raise IncompatibleModelError(
            "The fitted pipeline feature names do not "
            "match registered metadata."
        )

    if getattr(
        pipeline,
        "n_features_in_",
        None,
    ) != len(expected_features):
        raise IncompatibleModelError(
            "The fitted pipeline feature count is incompatible."
        )

    # Verify preprocessing feature groups.

    feature_schema = input_schema.feature_schema

    expected_groups = {}

    if feature_schema.numerical_columns:
        expected_groups["numerical"] = list(
            feature_schema.numerical_columns
        )

    categorical_columns = (
        feature_schema.categorical_columns
        + feature_schema.boolean_columns
    )

    if categorical_columns:
        expected_groups["categorical"] = list(
            categorical_columns
        )

    actual_groups = {}

    for name, transformer, columns in preprocessor.transformers_:

        if name == "remainder":

            if transformer != "drop" or len(columns) != 0:
                raise IncompatibleModelError(
                    "Unexpected remainder preprocessing."
                )

            continue

        if not isinstance(transformer, Pipeline):
            raise IncompatibleModelError(
                "Invalid fitted preprocessing pipeline."
            )

        actual_groups[name] = list(columns)

    if actual_groups != expected_groups:
        raise IncompatibleModelError(
            "Fitted preprocessing groups do not "
            "match registered metadata."
        )

    # Verify class labels and their ordering.

    try:
        fitted_classes = np.asarray(
            pipeline.classes_
        )

        if fitted_classes.ndim != 1:
            raise ValueError(
                "Invalid classifier class dimensions."
            )

        fitted_labels = [
            normalize_class_label(label)
            for label in fitted_classes
        ]

    except MemoryError:
        raise

    except Exception:
        raise IncompatibleModelError(
            "The fitted classifier contains invalid class labels."
        ) from None

    if not class_label_sequences_match(
        fitted_labels,
        input_schema.class_labels,
    ):
        raise IncompatibleModelError(
            "The fitted classifier class labels do not "
            "match registered metadata."
        )

    # Verify probability capability.

    metadata = get_model_metadata(
        input_schema.model_name
    )

    expected_probabilities = (
        metadata.supports_predict_proba
    )

    actual_probabilities = callable(
        getattr(pipeline, "predict_proba", None)
    )

    if (
        input_schema.supports_probabilities
        != expected_probabilities
        or actual_probabilities
        != expected_probabilities
    ):
        raise IncompatibleModelError(
            "The fitted classifier probability capability "
            "does not match registered metadata."
        )


# ============================================================
# Prediction output normalization
# ============================================================


def normalize_predictions(
    raw_predictions,
    expected_count: int,
    class_labels: list,
) -> list:
    """Validate and normalize classifier prediction outputs."""

    try:
        predictions = np.asarray(
            raw_predictions,
            dtype=object,
        )

        if predictions.ndim != 1:
            raise ValueError(
                "Predictions must be one-dimensional."
            )

        if len(predictions) != expected_count:
            raise ValueError(
                "Unexpected number of predictions."
            )

        normalized = [
            normalize_class_label(label)
            for label in predictions
        ]

        for label in normalized:

            if not class_label_exists(
                label,
                class_labels,
            ):
                raise ValueError(
                    "Unknown predicted class."
                )

        return normalized

    except MemoryError:
        raise

    except Exception:
        raise PredictionExecutionError(
            "The classifier returned invalid prediction labels."
        ) from None


# ============================================================
# Probability output normalization
# ============================================================


def normalize_probability_matrix(
    raw_probabilities,
    expected_count: int,
    class_labels: list,
) -> list[list[ClassProbabilityResponse]]:
    """Validate probability dimensions, scores and class order."""

    try:
        probabilities = np.asarray(
            raw_probabilities
        )

        expected_shape = (
            expected_count,
            len(class_labels),
        )

        if probabilities.shape != expected_shape:
            raise ValueError(
                "Unexpected probability matrix shape."
            )

        if probabilities.dtype.kind not in "iuf":
            raise ValueError(
                "Probabilities must contain numerical values."
            )

        results = []

        for row in probabilities:

            scores = [
                safe_metric(value)
                for value in row
            ]

            if not math.isclose(
                math.fsum(scores),
                1.0,
                rel_tol=0.0,
                abs_tol=1e-6,
            ):
                raise ValueError(
                    "Class probabilities must sum to one."
                )

            results.append(
                [
                    ClassProbabilityResponse(
                        label=label,
                        probability=score,
                    )
                    for label, score in zip(
                        class_labels,
                        scores,
                    )
                ]
            )

        return results

    except MemoryError:
        raise

    except Exception:
        raise PredictionExecutionError(
            "The classifier returned invalid probabilities."
        ) from None



# ============================================================
# Batch classification inference
# ============================================================


def predict_classification_batch(
    pipeline: Pipeline,
    records: list[FeatureRecord],
    input_schema: ModelInputSchemaResponse,
) -> InferenceResult:
    """Execute inference using a previously fitted pipeline."""

    dataframe = build_prediction_dataframe(
        records=records,
        input_schema=input_schema,
    )

    validate_pipeline_compatibility(
        pipeline=pipeline,
        input_schema=input_schema,
    )

    started_at = perf_counter()

    try:
        raw_predictions = pipeline.predict(
            dataframe
        )

        raw_probabilities = None

        if input_schema.supports_probabilities:

            raw_probabilities = pipeline.predict_proba(
                dataframe
            )

    except MemoryError:
        raise

    except Exception:
        raise PredictionExecutionError(
            "The trained model could not complete prediction."
        ) from None

    prediction_duration = (
        perf_counter() - started_at
    )

    predictions = normalize_predictions(
        raw_predictions=raw_predictions,
        expected_count=len(records),
        class_labels=input_schema.class_labels,
    )

    probability_results = None

    if input_schema.supports_probabilities:

        probability_results = normalize_probability_matrix(
            raw_probabilities=raw_probabilities,
            expected_count=len(records),
            class_labels=input_schema.class_labels,
        )

    try:
        results = tuple(
            PredictionResult(
                prediction=prediction,
                probabilities=(
                    probability_results[index]
                    if probability_results is not None
                    else None
                ),
            )
            for index, prediction in enumerate(predictions)
        )

    except MemoryError:
        raise

    except Exception:
        raise PredictionExecutionError(
            "The prediction results could not be validated."
        ) from None

    return InferenceResult(
        predictions=results,
        prediction_duration_seconds=prediction_duration,
    )


# ============================================================
# Single classification inference
# ============================================================


def predict_classification(
    pipeline: Pipeline,
    record: FeatureRecord,
    input_schema: ModelInputSchemaResponse,
) -> InferenceResult:
    """Execute inference for a single raw input record."""

    return predict_classification_batch(
        pipeline=pipeline,
        records=[record],
        input_schema=input_schema,
    )
