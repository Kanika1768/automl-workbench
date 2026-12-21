
import math

from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    StrictBool,
    StrictInt,
    StrictStr,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.schemas.registered_model import ModelVersion

from app.schemas.training import ModelName

from app.schemas.training_run import (
    ClassLabel,
    MetricScore,
    FeatureSchemaResponse,
)


# ============================================================
# Prediction limits
# ============================================================


MAX_BATCH_SIZE = 1000


MAX_CATEGORICAL_VALUE_LENGTH = 10000

PROBABILITY_SUM_TOLERANCE = 1e-6


# ============================================================
# Reusable field types
# ============================================================


FeatureName = Annotated[
    str,
    StringConstraints(
        strict=True,
        min_length=1,
    ),
]


FeatureValue = (
    StrictStr
    | StrictBool
    | StrictInt
    | Annotated[
        FiniteFloat,
        Field(strict=True),
    ]
    | None
)


FeatureRecord = Annotated[
    dict[FeatureName, FeatureValue],
    Field(min_length=1),
]

PredictionDuration = Annotated[
    FiniteFloat,
    Field(
        strict=True,
        ge=0,
    ),
]


FeatureType = Literal[
    "numerical",
    "categorical",
    "boolean",
]


# ============================================================
# Shared schema configuration
# ============================================================


class PredictionSchemaBase(BaseModel):
    """Shared validation settings for prediction schemas."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
        hide_input_in_errors=True,
    )


# ============================================================
# Raw feature validation
# ============================================================


def validate_raw_feature_record(value):
    """Validate raw input before Pydantic type coercion."""

    if not isinstance(value, dict):
        raise ValueError(
            "Features must be provided as an object."
        )

    if not value:
        raise ValueError(
            "Invalid number of input features."
        )

    for name, feature_value in value.items():

        if type(name) is not str or not name.strip():
            raise ValueError(
                "Feature names must be non-blank strings."
            )

        if feature_value is None:
            continue

        if type(feature_value) not in (
            str,
            bool,
            int,
            float,
        ):
            raise ValueError(
                "Feature values must be supported "
                "scalar values or null."
            )

        if type(feature_value) is str:
            if len(feature_value) > (
                MAX_CATEGORICAL_VALUE_LENGTH
            ):
                raise ValueError(
                    "Categorical value exceeds "
                    "the maximum supported length."
                )

        if type(feature_value) in (int, float):
            try:
                finite = math.isfinite(feature_value)

            except OverflowError:
                finite = False

            if not finite:
                raise ValueError(
                    "Numerical feature values "
                    "must be finite."
                )

    return value


def validate_raw_class_label(value):
    """Reject unsupported class label types."""

    if type(value) not in (
        str,
        bool,
        int,
        float,
    ):
        raise ValueError(
            "Invalid classification label."
        )

    if type(value) is float:
        if not math.isfinite(value):
            raise ValueError(
                "Class labels must be finite."
            )

    return value


def validate_class_labels(labels):
    """Validate classification label uniqueness."""

    if len(labels) != len(set(labels)):
        raise ValueError(
            "Class labels must be unique."
        )

    string_labels = [
        isinstance(label, str)
        for label in labels
    ]

    if any(string_labels) and not all(string_labels):
        raise ValueError(
            "String and non-string class labels "
            "cannot be mixed."
        )

    return labels

def class_labels_match(first, second):
    """Compare class labels without implicit type equivalence."""

    return (
        type(first) is type(second)
        and first == second
    )


def class_label_exists(label, labels):
    """Check whether an exact class label exists."""

    return any(
        class_labels_match(label, candidate)
        for candidate in labels
    )


def class_label_sequences_match(first, second):
    """Compare ordered class labels and their exact types."""

    return (
        len(first) == len(second)
        and all(
            class_labels_match(left, right)
            for left, right in zip(first, second)
        )
    )

# ============================================================
# Single prediction request
# ============================================================


class PredictionRequest(PredictionSchemaBase):
    """Request classification of one raw input record."""

    features: FeatureRecord

    @field_validator("features", mode="before")
    @classmethod
    def validate_features(cls, value):
        return validate_raw_feature_record(value)


# ============================================================
# Batch prediction request
# ============================================================


class BatchPredictionRequest(PredictionSchemaBase):
    """Request classification of multiple raw records."""

    records: list[FeatureRecord] = Field(
        min_length=1,
        max_length=MAX_BATCH_SIZE,
    )

    @field_validator("records", mode="before")
    @classmethod
    def validate_records(cls, value):

        if not isinstance(value, list):
            raise ValueError(
                "Prediction records must be an array."
            )

        if not 1 <= len(value) <= MAX_BATCH_SIZE:
            raise ValueError(
                "Invalid prediction batch size."
            )

        for record in value:
            validate_raw_feature_record(record)

        return value


# ============================================================
# Model identity
# ============================================================


class PredictionModelIdentity(PredictionSchemaBase):
    """Identity of the registered model used for inference."""

    model_id: UUID

    model_name: ModelName

    version: ModelVersion


# ============================================================
# Model input schema discovery
# ============================================================


class ModelInputFeatureResponse(PredictionSchemaBase):
    """Description of one expected raw input feature."""

    name: FeatureName

    feature_type: FeatureType

    required: Literal[True] = True

    nullable: Literal[True] = True

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):

        if not value.strip():
            raise ValueError(
                "Feature name cannot be blank."
            )

        return value


class ModelInputSchemaResponse(PredictionModelIdentity):
    """Expected input structure of a registered model."""

    feature_schema: FeatureSchemaResponse

    features: list[ModelInputFeatureResponse] = Field(
        min_length=1,
    )

    target_column: FeatureName

    excluded_columns: tuple[FeatureName, ...]

    class_labels: list[ClassLabel] = Field(
        min_length=2,
        max_length=100,
    )

    supports_probabilities: StrictBool

    max_batch_size: Literal[MAX_BATCH_SIZE] = (
        MAX_BATCH_SIZE
    )

    @field_validator("class_labels", mode="before")
    @classmethod
    def validate_raw_labels(cls, value):

        if not isinstance(value, (list, tuple)):
            raise ValueError(
                "Class labels must be an array."
            )

        for label in value:
            validate_raw_class_label(label)

        return value

    @model_validator(mode="after")
    def validate_input_schema(self):
        """Validate consistency with training metadata."""

        validate_class_labels(self.class_labels)
        expected_probabilities = (
            self.model_name != "svm"
        )

        if self.supports_probabilities != expected_probabilities:
            raise ValueError(
                "Probability availability does not match "
                "the registered model configuration."
            )
        schema = self.feature_schema

        feature_names = [
            feature.name
            for feature in self.features
        ]

        if feature_names != list(schema.feature_columns):
            raise ValueError(
                "Input features must match "
                "the original training feature order."
            )

        if len(feature_names) != len(set(feature_names)):
            raise ValueError(
                "Input feature names must be unique."
            )

        expected_types = {
            **{
                name: "numerical"
                for name in schema.numerical_columns
            },
            **{
                name: "categorical"
                for name in schema.categorical_columns
            },
            **{
                name: "boolean"
                for name in schema.boolean_columns
            },
        }

        for feature in self.features:
            if expected_types.get(feature.name) != (
                feature.feature_type
            ):
                raise ValueError(
                    "Input feature type does not match "
                    "the original training schema."
                )

        if not self.target_column.strip():
            raise ValueError(
                "Target column cannot be blank."
            )

        if self.target_column in feature_names:
            raise ValueError(
                "Target column cannot be an input feature."
            )

        if self.target_column in self.excluded_columns:
            raise ValueError(
                "Target column cannot be excluded."
            )

        if len(set(self.excluded_columns)) != len(
            self.excluded_columns
        ):
            raise ValueError(
                "Excluded columns must be unique."
            )

        if any(
            not column.strip()
            for column in self.excluded_columns
        ):
            raise ValueError(
                "Excluded columns cannot be blank."
            )

        if set(feature_names).intersection(
            self.excluded_columns
        ):
            raise ValueError(
                "Excluded columns cannot be input features."
            )

        return self


# ============================================================
# Class probability response
# ============================================================


class ClassProbabilityResponse(PredictionSchemaBase):
    """Probability associated with one class label."""

    label: ClassLabel

    probability: MetricScore

    @field_validator("label", mode="before")
    @classmethod
    def validate_label(cls, value):
        return validate_raw_class_label(value)


# ============================================================
# Individual prediction result
# ============================================================


class PredictionResult(PredictionSchemaBase):
    """Classification result for one input record."""

    prediction: ClassLabel

    probabilities: list[ClassProbabilityResponse] | None = (
        Field(
            min_length=2,
            max_length=100,
        )
    )

    @field_validator("prediction", mode="before")
    @classmethod
    def validate_prediction(cls, value):
        return validate_raw_class_label(value)

    @model_validator(mode="after")
    def validate_probabilities(self):
        """Validate optional class probability distribution."""

        if self.probabilities is None:
            return self

        labels = [
            item.label
            for item in self.probabilities
        ]

        validate_class_labels(labels)

        if not class_label_exists(self.prediction, labels):
            raise ValueError(
                "Predicted class must be included "
                "in the probability distribution."
            )

        probability_sum = math.fsum(
            item.probability
            for item in self.probabilities
        )

        if not math.isclose(
            probability_sum,
            1.0,
            rel_tol=0.0,
            abs_tol=PROBABILITY_SUM_TOLERANCE,
        ):
            raise ValueError(
                "Class probabilities must sum to one."
            )

        return self


# ============================================================
# Shared prediction response metadata
# ============================================================


class PredictionResponseBase(PredictionModelIdentity):
    """Metadata shared by single and batch predictions."""

    class_labels: list[ClassLabel] = Field(
        min_length=2,
        max_length=100,
    )

    prediction_duration_seconds: PredictionDuration

    @field_validator("class_labels", mode="before")
    @classmethod
    def validate_raw_labels(cls, value):

        if not isinstance(value, (list, tuple)):
            raise ValueError(
                "Class labels must be an array."
            )

        for label in value:
            validate_raw_class_label(label)

        return value

    @field_validator("class_labels")
    @classmethod
    def validate_labels(cls, value):
        return validate_class_labels(value)


    def validate_prediction_result(
        self,
        result: PredictionResult,
    ):
        """Validate result against registered class metadata."""

        if not class_label_exists(
            result.prediction,
            self.class_labels,
        ):
            raise ValueError(
                "Prediction is not a registered class label."
            )

        expected_probabilities = (
            self.model_name != "svm"
        )

        actual_probabilities = (
            result.probabilities is not None
        )

        if expected_probabilities != actual_probabilities:
            raise ValueError(
                "Probability availability does not match "
                "the registered model configuration."
            )

        if result.probabilities is not None:

            probability_labels = [
                item.label
                for item in result.probabilities
            ]

            if not class_label_sequences_match(
                probability_labels,
                self.class_labels,
            ):
                raise ValueError(
                    "Probability labels must match "
                    "registered class labels and order."
                )



# ============================================================
# Single prediction response
# ============================================================


class PredictionResponse(PredictionResponseBase):
    """Complete response for a single prediction."""

    result: PredictionResult

    @model_validator(mode="after")
    def validate_result(self):

        self.validate_prediction_result(
            self.result
        )

        return self


# ============================================================
# Batch prediction response
# ============================================================


class BatchPredictionResponse(PredictionResponseBase):
    """Ordered classification results for multiple records."""

    predictions: list[PredictionResult] = Field(
        min_length=1,
        max_length=MAX_BATCH_SIZE,
    )

    prediction_count: int = Field(
        strict=True,
        ge=1,
        le=MAX_BATCH_SIZE,
    )

    @model_validator(mode="after")
    def validate_batch_results(self):

        if self.prediction_count != len(self.predictions):
            raise ValueError(
                "Prediction count must match "
                "the number of returned results."
            )

        probability_availability = set()

        for result in self.predictions:

            self.validate_prediction_result(result)

            probability_availability.add(
                result.probabilities is not None
            )

        if len(probability_availability) > 1:
            raise ValueError(
                "Probability availability must be "
                "consistent across batch predictions."
            )

        return self


