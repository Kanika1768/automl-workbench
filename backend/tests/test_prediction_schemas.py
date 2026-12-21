
import json
import math

from copy import deepcopy
from decimal import Decimal
from uuid import uuid4

import pytest

from pydantic import ValidationError

from app.schemas.prediction import (
    MAX_BATCH_SIZE,
    MAX_CATEGORICAL_VALUE_LENGTH,
    PredictionRequest,
    BatchPredictionRequest,
    ModelInputFeatureResponse,
    ModelInputSchemaResponse,
    ClassProbabilityResponse,
    PredictionResult,
    PredictionResponse,
    BatchPredictionResponse,
)


# ============================================================
# A. Single prediction request validation
# ============================================================


@pytest.mark.parametrize(
    "value",
    [
        0,
        25,
        -25,
        1.5,
        -1.5,
        0.0,
        True,
        False,
        "Engineering",
        "25",
        "true",
        "",
        " ",
        None,
        "ગુજરાતી",
    ],
)
def test_single_request_preserves_scalar_type(value):

    request = PredictionRequest(
        features={"feature": value}
    )

    actual = request.features["feature"]

    assert actual == value

    assert type(actual) is type(value)


def test_single_request_accepts_mixed_feature_types():

    features = {
        "age": 25,
        "salary": 45000.50,
        "department": "Engineering",
        "active": True,
        "experience": None,
    }

    request = PredictionRequest(
        features=features
    )

    assert request.features == features

    assert type(request.features["age"]) is int

    assert type(request.features["salary"]) is float

    assert type(request.features["active"]) is bool


@pytest.mark.parametrize(
    "features",
    [
        {},
        None,
        [],
        [1, 2],
        "invalid",
        25,
        True,
        {"": 1},
        {" ": 1},
        {"\t": 1},
        {"\n": 1},
        {1: "value"},
        {None: "value"},
        {"age": []},
        {"age": [25]},
        {"age": {"value": 25}},
        {"age": (25,)},
        {"age": {25}},
        {"age": b"25"},
        {"age": Decimal("25")},
        {"age": complex(1, 2)},
        {"age": float("nan")},
        {"age": float("inf")},
        {"age": float("-inf")},
        {"age": 10**400},
    ],
)
def test_single_request_rejects_invalid_features(
    features,
):

    with pytest.raises(ValidationError):

        PredictionRequest(
            features=features
        )


def test_single_request_requires_features():

    with pytest.raises(ValidationError):

        PredictionRequest()


@pytest.mark.parametrize(
    "extra_field",
    [
        "model_id",
        "target",
        "prediction",
        "user_id",
        "unexpected",
    ],
)
def test_single_request_rejects_extra_fields(
    extra_field,
):

    payload = {
        "features": {"age": 25},
        extra_field: "unexpected",
    }

    with pytest.raises(ValidationError):

        PredictionRequest.model_validate(
            payload
        )


def test_single_request_accepts_maximum_string_length():

    value = "x" * MAX_CATEGORICAL_VALUE_LENGTH

    request = PredictionRequest(
        features={"category": value}
    )

    assert request.features["category"] == value


def test_single_request_rejects_oversized_string():

    value = "x" * (
        MAX_CATEGORICAL_VALUE_LENGTH + 1
    )

    with pytest.raises(ValidationError):

        PredictionRequest(
            features={"category": value}
        )


def test_single_request_preserves_exact_feature_names():

    features = {
        "Age": 25,
        "age": 30,
        "Annual Salary": 50000,
        " department ": "Engineering",
    }

    request = PredictionRequest(
        features=features
    )

    assert request.features == features

    assert list(request.features) == list(features)


def test_single_request_supports_wide_feature_schema():

    features = {
        f"feature_{index}": index
        for index in range(250)
    }

    request = PredictionRequest(
        features=features
    )

    assert len(request.features) == 250


def test_single_request_does_not_mutate_input():

    features = {
        "age": 25,
        "department": "Engineering",
        "active": True,
    }

    original = deepcopy(features)

    PredictionRequest(
        features=features
    )

    assert features == original


def test_single_request_json_roundtrip():

    request = PredictionRequest(
        features={
            "age": 25,
            "salary": 45000.50,
            "active": True,
            "department": "Engineering",
            "experience": None,
        }
    )

    restored = PredictionRequest.model_validate_json(
        request.model_dump_json()
    )

    assert restored == request


def test_single_request_serializes_strict_json():

    request = PredictionRequest(
        features={
            "age": 25,
            "salary": 45000.50,
            "experience": None,
        }
    )

    serialized = json.dumps(
        request.model_dump(mode="json"),
        allow_nan=False,
    )

    assert json.loads(serialized) == (
        request.model_dump(mode="json")
    )


def test_single_request_preserves_numeric_string():

    request = PredictionRequest(
        features={"age": "25"}
    )

    assert request.features["age"] == "25"

    assert type(request.features["age"]) is str



# ============================================================
# B. Batch prediction request validation
# ============================================================


def test_batch_request_accepts_single_record():

    request = BatchPredictionRequest(
        records=[{"age": 25}]
    )

    assert len(request.records) == 1


def test_batch_request_accepts_multiple_records():

    records = [
        {"age": 25, "active": True},
        {"age": 35, "active": False},
        {"age": None, "active": True},
    ]

    request = BatchPredictionRequest(
        records=records
    )

    assert request.records == records


def test_batch_request_preserves_record_order():

    records = [
        {"age": 40},
        {"age": 20},
        {"age": 30},
        {"age": 10},
    ]

    request = BatchPredictionRequest(
        records=records
    )

    assert [
        record["age"]
        for record in request.records
    ] == [40, 20, 30, 10]


def test_batch_request_accepts_duplicate_records():

    records = [
        {"age": 25},
        {"age": 25},
    ]

    request = BatchPredictionRequest(
        records=records
    )

    assert len(request.records) == 2

    assert request.records[0] == request.records[1]


def test_batch_request_accepts_maximum_batch_size():

    records = [
        {"age": index}
        for index in range(MAX_BATCH_SIZE)
    ]

    request = BatchPredictionRequest(
        records=records
    )

    assert len(request.records) == MAX_BATCH_SIZE


def test_batch_request_rejects_oversized_batch():

    records = [
        {"age": index}
        for index in range(MAX_BATCH_SIZE + 1)
    ]

    with pytest.raises(ValidationError):

        BatchPredictionRequest(
            records=records
        )


@pytest.mark.parametrize(
    "records",
    [
        [],
        None,
        {},
        {"age": 25},
        "invalid",
        25,
        True,
        ({"age": 25},),
        [None],
        [25],
        ["invalid"],
        [[]],
        [{}],
        [{"age": 25}, {}],
        [{"age": 25}, None],
        [{"age": 25}, {"age": []}],
        [{"age": 25}, {"age": float("nan")}],
        [{"age": 25}, {"age": float("inf")}],
        [{"age": 25}, {"age": float("-inf")}],
        [{"age": 25}, {" ": 30}],
        [{"age": 25}, {1: 30}],
        [{"age": 25}, {"age": 10**400}],
        [
            {
                "category": "x" * (
                    MAX_CATEGORICAL_VALUE_LENGTH + 1
                )
            }
        ],
    ],
)
def test_batch_request_rejects_invalid_records(
    records,
):

    with pytest.raises(ValidationError):

        BatchPredictionRequest(
            records=records
        )


def test_batch_request_requires_records():

    with pytest.raises(ValidationError):

        BatchPredictionRequest()


@pytest.mark.parametrize(
    "extra_field",
    [
        "model_id",
        "user_id",
        "features",
        "prediction_count",
        "unexpected",
    ],
)
def test_batch_request_rejects_extra_fields(
    extra_field,
):

    payload = {
        "records": [{"age": 25}],
        extra_field: "unexpected",
    }

    with pytest.raises(ValidationError):

        BatchPredictionRequest.model_validate(
            payload
        )


def test_batch_request_does_not_mutate_input():

    records = [
        {"age": 25},
        {"age": None},
    ]

    original = deepcopy(records)

    BatchPredictionRequest(
        records=records
    )

    assert records == original


def test_batch_request_preserves_scalar_types():

    request = BatchPredictionRequest(
        records=[
            {"feature": 25},
            {"feature": 25.5},
            {"feature": True},
            {"feature": "25"},
            {"feature": None},
        ]
    )

    assert [
        type(record["feature"])
        for record in request.records
    ] == [
        int,
        float,
        bool,
        str,
        type(None),
    ]


def test_batch_request_json_roundtrip():

    request = BatchPredictionRequest(
        records=[
            {"age": 25, "active": True},
            {"age": None, "active": False},
        ]
    )

    restored = (
        BatchPredictionRequest.model_validate_json(
            request.model_dump_json()
        )
    )

    assert restored == request


def test_batch_request_defers_model_specific_validation():

    request = BatchPredictionRequest(
        records=[
            {"age": 25},
            {"department": "Engineering"},
        ]
    )

    assert len(request.records) == 2


# ============================================================
# C. Reusable response fixtures
# ============================================================


@pytest.fixture
def model_identity():
    return {
        "model_id": uuid4(),
        "model_name": "logistic_regression",
        "version": 1,
    }


@pytest.fixture
def input_schema_payload(model_identity):
    return {
        **model_identity,
        "feature_schema": {
            "feature_columns": [
                "age",
                "department",
                "active",
                "salary",
            ],
            "numerical_columns": [
                "age",
                "salary",
            ],
            "categorical_columns": [
                "department",
            ],
            "boolean_columns": [
                "active",
            ],
        },
        "features": [
            {
                "name": "age",
                "feature_type": "numerical",
            },
            {
                "name": "department",
                "feature_type": "categorical",
            },
            {
                "name": "active",
                "feature_type": "boolean",
            },
            {
                "name": "salary",
                "feature_type": "numerical",
            },
        ],
        "target_column": "churn",
        "excluded_columns": ["customer_id"],
        "class_labels": ["No", "Yes"],
        "supports_probabilities": True,
    }


@pytest.fixture
def prediction_result_payload():
    return {
        "prediction": "Yes",
        "probabilities": [
            {
                "label": "No",
                "probability": 0.2,
            },
            {
                "label": "Yes",
                "probability": 0.8,
            },
        ],
    }


@pytest.fixture
def prediction_response_payload(
    model_identity,
    prediction_result_payload,
):
    return {
        **model_identity,
        "class_labels": ["No", "Yes"],
        "prediction_duration_seconds": 0.012,
        "result": prediction_result_payload,
    }


@pytest.fixture
def batch_response_payload(
    model_identity,
    prediction_result_payload,
):
    return {
        **model_identity,
        "class_labels": ["No", "Yes"],
        "prediction_duration_seconds": 0.025,
        "prediction_count": 2,
        "predictions": [
            deepcopy(prediction_result_payload),
            {
                "prediction": "No",
                "probabilities": [
                    {
                        "label": "No",
                        "probability": 0.9,
                    },
                    {
                        "label": "Yes",
                        "probability": 0.1,
                    },
                ],
            },
        ],
    }

# ============================================================
# D. Individual input feature validation
# ============================================================


@pytest.mark.parametrize(
    "feature_type",
    [
        "numerical",
        "categorical",
        "boolean",
    ],
)
def test_input_feature_accepts_supported_types(
    feature_type,
):
    feature = ModelInputFeatureResponse(
        name="example",
        feature_type=feature_type,
    )

    assert feature.feature_type == feature_type
    assert feature.required is True
    assert feature.nullable is True


@pytest.mark.parametrize(
    "name",
    ["", " ", "\t", "\n", None, 25],
)
def test_input_feature_rejects_invalid_name(name):
    with pytest.raises(ValidationError):
        ModelInputFeatureResponse(
            name=name,
            feature_type="numerical",
        )


@pytest.mark.parametrize(
    "feature_type",
    [
        "numeric",
        "string",
        "integer",
        "float",
        "datetime",
        "unknown",
        None,
    ],
)
def test_input_feature_rejects_unsupported_type(
    feature_type,
):
    with pytest.raises(ValidationError):
        ModelInputFeatureResponse(
            name="age",
            feature_type=feature_type,
        )


@pytest.mark.parametrize(
    "field",
    ["required", "nullable"],
)
def test_input_feature_rejects_false_flags(field):
    payload = {
        "name": "age",
        "feature_type": "numerical",
        field: False,
    }

    with pytest.raises(ValidationError):
        ModelInputFeatureResponse.model_validate(
            payload
        )


def test_input_feature_preserves_exact_name():
    feature = ModelInputFeatureResponse(
        name=" Annual Salary ",
        feature_type="numerical",
    )

    assert feature.name == " Annual Salary "


def test_input_feature_rejects_extra_fields():
    with pytest.raises(ValidationError):
        ModelInputFeatureResponse(
            name="age",
            feature_type="numerical",
            unexpected=True,
        )

# ============================================================
# E. Model input schema discovery
# ============================================================


def test_model_input_schema_accepts_valid_payload(
    input_schema_payload,
):
    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    assert response.model_name == "logistic_regression"
    assert response.version == 1
    assert response.supports_probabilities is True
    assert response.max_batch_size == MAX_BATCH_SIZE
    assert len(response.features) == 4


def test_model_input_schema_preserves_feature_order(
    input_schema_payload,
):
    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    assert [
        feature.name
        for feature in response.features
    ] == [
        "age",
        "department",
        "active",
        "salary",
    ]


def test_model_input_schema_preserves_feature_types(
    input_schema_payload,
):
    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    assert [
        feature.feature_type
        for feature in response.features
    ] == [
        "numerical",
        "categorical",
        "boolean",
        "numerical",
    ]


def test_model_input_schema_supports_svm(
    input_schema_payload,
):
    input_schema_payload["model_name"] = "svm"
    input_schema_payload["supports_probabilities"] = False

    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    assert response.model_name == "svm"
    assert response.supports_probabilities is False


def test_model_input_schema_rejects_reordered_features(
    input_schema_payload,
):
    input_schema_payload["features"].reverse()

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_missing_feature(
    input_schema_payload,
):
    input_schema_payload["features"].pop()

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_unexpected_feature(
    input_schema_payload,
):
    input_schema_payload["features"].append(
        {
            "name": "unexpected",
            "feature_type": "numerical",
        }
    )

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_duplicate_feature(
    input_schema_payload,
):
    input_schema_payload["features"].append(
        deepcopy(
            input_schema_payload["features"][0]
        )
    )

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_wrong_feature_type(
    input_schema_payload,
):
    input_schema_payload["features"][0][
        "feature_type"
    ] = "categorical"

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_target_as_feature(
    input_schema_payload,
):
    input_schema_payload["target_column"] = "age"

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_excluded_target(
    input_schema_payload,
):
    input_schema_payload["excluded_columns"] = [
        "churn"
    ]

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_excluded_feature(
    input_schema_payload,
):
    input_schema_payload["excluded_columns"] = [
        "salary"
    ]

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_duplicate_exclusions(
    input_schema_payload,
):
    input_schema_payload["excluded_columns"] = [
        "customer_id",
        "customer_id",
    ]

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "target",
    ["", " ", "\t", None],
)
def test_model_input_schema_rejects_invalid_target(
    input_schema_payload,
    target,
):
    input_schema_payload["target_column"] = target

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "excluded",
    [
        [""],
        [" "],
        ["\t"],
        [None],
    ],
)
def test_model_input_schema_rejects_invalid_exclusions(
    input_schema_payload,
    excluded,
):
    input_schema_payload["excluded_columns"] = excluded

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "labels",
    [
        [],
        ["Yes"],
        ["Yes", "Yes"],
        [1, 1],
        [True, 1],
        [1, 1.0],
        ["Yes", 1],
        ["Yes", True],
        [None, "Yes"],
        [[], "Yes"],
        [{}, "Yes"],
        [float("nan"), 1],
        [float("inf"), 1],
        [float("-inf"), 1],
        list(range(101)),
        "Yes",
        None,
    ],
)
def test_model_input_schema_rejects_invalid_labels(
    input_schema_payload,
    labels,
):
    input_schema_payload["class_labels"] = labels

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "labels",
    [
        ["No", "Yes"],
        [0, 1],
        [0.5, 1.5],
        [False, True],
        list(range(100)),
    ],
)
def test_model_input_schema_accepts_valid_labels(
    input_schema_payload,
    labels,
):
    input_schema_payload["class_labels"] = labels

    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    assert response.class_labels == labels

    assert [
        type(label)
        for label in response.class_labels
    ] == [
        type(label)
        for label in labels
    ]


@pytest.mark.parametrize(
    "version",
    [
        0,
        -1,
        True,
        "1",
        1.5,
        2147483648,
    ],
)
def test_model_input_schema_rejects_invalid_version(
    input_schema_payload,
    version,
):
    input_schema_payload["version"] = version

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "value",
    [0, 1, "true", "false", None],
)
def test_model_input_schema_requires_strict_boolean(
    input_schema_payload,
    value,
):
    input_schema_payload[
        "supports_probabilities"
    ] = value

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


@pytest.mark.parametrize(
    "batch_size",
    [0, 999, 1001, "1000", None],
)
def test_model_input_schema_rejects_wrong_batch_limit(
    input_schema_payload,
    batch_size,
):
    input_schema_payload["max_batch_size"] = batch_size

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_unknown_model(
    input_schema_payload,
):
    input_schema_payload["model_name"] = "unknown"

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_invalid_model_id(
    input_schema_payload,
):
    input_schema_payload["model_id"] = "invalid-uuid"

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_rejects_internal_path(
    input_schema_payload,
):
    input_schema_payload["artifact_path"] = (
        "/private/models/example.joblib"
    )

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_model_input_schema_json_roundtrip(
    input_schema_payload,
):
    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    restored = (
        ModelInputSchemaResponse.model_validate_json(
            response.model_dump_json()
        )
    )

    assert restored == response


def test_model_input_schema_serializes_strict_json(
    input_schema_payload,
):
    response = ModelInputSchemaResponse.model_validate(
        input_schema_payload
    )

    json.dumps(
        response.model_dump(mode="json"),
        allow_nan=False,
    )


# ============================================================
# F. Individual class probability validation
# ============================================================


@pytest.mark.parametrize(
    "probability",
    [0.0, 0.1, 0.5, 0.99, 1.0],
)
def test_class_probability_accepts_valid_score(
    probability,
):
    result = ClassProbabilityResponse(
        label="Yes",
        probability=probability,
    )

    assert result.probability == probability


@pytest.mark.parametrize(
    "probability",
    [
        -0.01,
        1.01,
        -1.0,
        2.0,
        float("nan"),
        float("inf"),
        float("-inf"),
        "0.5",
        True,
        False,
        None,
        [],
        {},
    ],
)
def test_class_probability_rejects_invalid_score(
    probability,
):
    with pytest.raises(ValidationError):
        ClassProbabilityResponse(
            label="Yes",
            probability=probability,
        )


@pytest.mark.parametrize(
    "label",
    ["Yes", "No", 0, 1, 1.5, True, False],
)
def test_class_probability_preserves_label_type(
    label,
):
    result = ClassProbabilityResponse(
        label=label,
        probability=0.5,
    )

    assert result.label == label
    assert type(result.label) is type(label)


@pytest.mark.parametrize(
    "label",
    [
        None,
        [],
        {},
        (1,),
        b"Yes",
        Decimal("1"),
        float("nan"),
        float("inf"),
        float("-inf"),
    ],
)
def test_class_probability_rejects_invalid_label(
    label,
):
    with pytest.raises(ValidationError):
        ClassProbabilityResponse(
            label=label,
            probability=0.5,
        )


def test_class_probability_rejects_extra_fields():

    with pytest.raises(ValidationError):
        ClassProbabilityResponse(
            label="Yes",
            probability=0.5,
            confidence=0.9,
        )


def test_class_probability_json_roundtrip():

    result = ClassProbabilityResponse(
        label=True,
        probability=0.75,
    )

    restored = (
        ClassProbabilityResponse.model_validate_json(
            result.model_dump_json()
        )
    )

    assert restored == result
    assert type(restored.label) is bool


# ============================================================
# G. Prediction result and probability distribution
# ============================================================


def test_prediction_result_accepts_valid_distribution(
    prediction_result_payload,
):
    result = PredictionResult.model_validate(
        prediction_result_payload
    )

    assert result.prediction == "Yes"

    assert len(result.probabilities) == 2

    assert math.isclose(
        sum(
            item.probability
            for item in result.probabilities
        ),
        1.0,
    )


def test_prediction_result_accepts_unavailable_probabilities():

    result = PredictionResult(
        prediction="Yes",
        probabilities=None,
    )

    assert result.prediction == "Yes"
    assert result.probabilities is None


@pytest.mark.parametrize(
    "probabilities",
    [
        [],
        [{"label": "Yes", "probability": 1.0}],
        [
            {"label": index, "probability": 1 / 101}
            for index in range(101)
        ],
    ],
)
def test_prediction_result_rejects_invalid_class_count(
    probabilities,
):
    with pytest.raises(ValidationError):
        PredictionResult(
            prediction="Yes",
            probabilities=probabilities,
        )


@pytest.mark.parametrize(
    "scores",
    [
        [0.2, 0.2],
        [0.8, 0.8],
        [0.0, 0.0],
        [1.0, 1.0],
        [0.4, 0.59],
        [0.5, 0.50001],
    ],
)
def test_prediction_result_rejects_invalid_probability_sum(
    scores,
):
    with pytest.raises(ValidationError):
        PredictionResult(
            prediction="Yes",
            probabilities=[
                {
                    "label": "No",
                    "probability": scores[0],
                },
                {
                    "label": "Yes",
                    "probability": scores[1],
                },
            ],
        )


def test_prediction_result_accepts_rounding_tolerance():

    result = PredictionResult(
        prediction="Yes",
        probabilities=[
            {"label": "No", "probability": 0.4},
            {"label": "Yes", "probability": 0.6000001},
        ],
    )

    assert result.prediction == "Yes"


def test_prediction_result_accepts_zero_probability():

    result = PredictionResult(
        prediction="Yes",
        probabilities=[
            {"label": "No", "probability": 0.0},
            {"label": "Yes", "probability": 1.0},
        ],
    )

    assert result.probabilities[0].probability == 0.0


def test_prediction_result_accepts_multiclass_distribution():

    result = PredictionResult(
        prediction="B",
        probabilities=[
            {"label": "A", "probability": 0.1},
            {"label": "B", "probability": 0.7},
            {"label": "C", "probability": 0.2},
        ],
    )

    assert len(result.probabilities) == 3


def test_prediction_result_accepts_maximum_class_count():

    result = PredictionResult(
        prediction=0,
        probabilities=[
            {
                "label": index,
                "probability": 0.01,
            }
            for index in range(100)
        ],
    )

    assert len(result.probabilities) == 100


@pytest.mark.parametrize(
    "labels",
    [
        ["Yes", "Yes"],
        [1, 1],
        [True, 1],
        [1, 1.0],
        ["Yes", 1],
    ],
)
def test_prediction_result_rejects_inconsistent_labels(
    labels,
):
    with pytest.raises(ValidationError):
        PredictionResult(
            prediction=labels[0],
            probabilities=[
                {
                    "label": labels[0],
                    "probability": 0.5,
                },
                {
                    "label": labels[1],
                    "probability": 0.5,
                },
            ],
        )


def test_prediction_result_rejects_unregistered_prediction(
    prediction_result_payload,
):
    prediction_result_payload["prediction"] = "Unknown"

    with pytest.raises(ValidationError):
        PredictionResult.model_validate(
            prediction_result_payload
        )


@pytest.mark.parametrize(
    "prediction,labels",
    [
        (True, [0, 1]),
        (False, [0, 1]),
        (1, [False, True]),
        (0, [False, True]),
        (1.0, [0, 1]),
        (1, [0.0, 1.0]),
    ],
)
def test_prediction_result_rejects_label_type_mismatch(
    prediction,
    labels,
):
    with pytest.raises(ValidationError):
        PredictionResult(
            prediction=prediction,
            probabilities=[
                {
                    "label": label,
                    "probability": 0.5,
                }
                for label in labels
            ],
        )


def test_prediction_result_does_not_require_probability_argmax():

    result = PredictionResult(
        prediction="No",
        probabilities=[
            {"label": "No", "probability": 0.4},
            {"label": "Yes", "probability": 0.6},
        ],
    )

    assert result.prediction == "No"


def test_prediction_result_requires_probability_field():

    with pytest.raises(ValidationError):
        PredictionResult(
            prediction="Yes",
        )


def test_prediction_result_requires_prediction_field():

    with pytest.raises(ValidationError):
        PredictionResult(
            probabilities=None,
        )


def test_prediction_result_rejects_extra_fields():

    with pytest.raises(ValidationError):
        PredictionResult(
            prediction="Yes",
            probabilities=None,
            confidence=0.9,
        )


def test_prediction_result_json_roundtrip(
    prediction_result_payload,
):
    result = PredictionResult.model_validate(
        prediction_result_payload
    )

    restored = PredictionResult.model_validate_json(
        result.model_dump_json()
    )

    assert restored == result



# ============================================================
# H. Single prediction response validation
# ============================================================


def test_single_response_accepts_valid_payload(
    prediction_response_payload,
):
    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    assert response.version == 1
    assert response.result.prediction == "Yes"
    assert response.class_labels == ["No", "Yes"]


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
    ],
)
def test_single_response_supports_probability_models(
    prediction_response_payload,
    model_name,
):
    prediction_response_payload["model_name"] = model_name

    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    assert response.result.probabilities is not None


def test_single_response_supports_svm_without_probabilities(
    prediction_response_payload,
):
    prediction_response_payload["model_name"] = "svm"

    prediction_response_payload["result"][
        "probabilities"
    ] = None

    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    assert response.result.probabilities is None


def test_single_response_rejects_svm_probabilities(
    prediction_response_payload,
):
    prediction_response_payload["model_name"] = "svm"

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
    ],
)
def test_single_response_requires_supported_probabilities(
    prediction_response_payload,
    model_name,
):
    prediction_response_payload["model_name"] = model_name

    prediction_response_payload["result"][
        "probabilities"
    ] = None

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_rejects_unknown_prediction(
    prediction_response_payload,
):
    prediction_response_payload["model_name"] = "svm"

    prediction_response_payload["result"] = {
        "prediction": "Unknown",
        "probabilities": None,
    }

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_rejects_reordered_probabilities(
    prediction_response_payload,
):
    prediction_response_payload["result"][
        "probabilities"
    ].reverse()

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_rejects_missing_probability_class(
    prediction_response_payload,
):
    prediction_response_payload["class_labels"] = [
        "No",
        "Yes",
        "Unknown",
    ]

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_rejects_probability_label_mismatch(
    prediction_response_payload,
):
    prediction_response_payload["result"][
        "probabilities"
    ][0]["label"] = "Unknown"

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


@pytest.mark.parametrize(
    "prediction,labels",
    [
        (True, [0, 1]),
        (False, [0, 1]),
        (1, [False, True]),
        (1.0, [0, 1]),
        (1, [0.0, 1.0]),
    ],
)
def test_single_response_rejects_exact_label_type_mismatch(
    prediction_response_payload,
    prediction,
    labels,
):
    prediction_response_payload["model_name"] = "svm"
    prediction_response_payload["class_labels"] = labels

    prediction_response_payload["result"] = {
        "prediction": prediction,
        "probabilities": None,
    }

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_rejects_probability_type_mismatch(
    prediction_response_payload,
):
    prediction_response_payload["class_labels"] = [0, 1]

    prediction_response_payload["result"] = {
        "prediction": 1,
        "probabilities": [
            {"label": False, "probability": 0.2},
            {"label": 1, "probability": 0.8},
        ],
    }

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


@pytest.mark.parametrize(
    "duration",
    [
        -1.0,
        -0.001,
        float("nan"),
        float("inf"),
        float("-inf"),
        "0.1",
        True,
        None,
    ],
)
def test_single_response_rejects_invalid_duration(
    prediction_response_payload,
    duration,
):
    prediction_response_payload[
        "prediction_duration_seconds"
    ] = duration

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_accepts_zero_duration(
    prediction_response_payload,
):
    prediction_response_payload[
        "prediction_duration_seconds"
    ] = 0.0

    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    assert response.prediction_duration_seconds == 0.0


def test_single_response_rejects_internal_artifact_path(
    prediction_response_payload,
):
    prediction_response_payload["artifact_path"] = (
        "/private/models/example.joblib"
    )

    with pytest.raises(ValidationError):
        PredictionResponse.model_validate(
            prediction_response_payload
        )


def test_single_response_json_roundtrip(
    prediction_response_payload,
):
    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    restored = PredictionResponse.model_validate_json(
        response.model_dump_json()
    )

    assert restored == response


def test_single_response_serializes_strict_json(
    prediction_response_payload,
):
    response = PredictionResponse.model_validate(
        prediction_response_payload
    )

    json.dumps(
        response.model_dump(mode="json"),
        allow_nan=False,
    )

# ============================================================
# I. Batch prediction response validation
# ============================================================


def test_batch_response_accepts_valid_payload(
    batch_response_payload,
):
    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    assert response.prediction_count == 2
    assert len(response.predictions) == 2


def test_batch_response_preserves_prediction_order(
    batch_response_payload,
):
    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    assert [
        result.prediction
        for result in response.predictions
    ] == ["Yes", "No"]


def test_batch_response_accepts_single_result(
    batch_response_payload,
):
    batch_response_payload["predictions"] = (
        batch_response_payload["predictions"][:1]
    )

    batch_response_payload["prediction_count"] = 1

    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    assert response.prediction_count == 1


def test_batch_response_accepts_maximum_batch_size(
    batch_response_payload,
):
    batch_response_payload["predictions"] = [
        deepcopy(
            batch_response_payload["predictions"][0]
        )
        for _ in range(MAX_BATCH_SIZE)
    ]

    batch_response_payload[
        "prediction_count"
    ] = MAX_BATCH_SIZE

    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    assert len(response.predictions) == MAX_BATCH_SIZE


def test_batch_response_rejects_oversized_batch(
    batch_response_payload,
):
    batch_response_payload["predictions"] = [
        deepcopy(
            batch_response_payload["predictions"][0]
        )
        for _ in range(MAX_BATCH_SIZE + 1)
    ]

    batch_response_payload[
        "prediction_count"
    ] = MAX_BATCH_SIZE + 1

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


@pytest.mark.parametrize(
    "count",
    [0, -1, 1, 3, True, "2", 2.0, None],
)
def test_batch_response_rejects_invalid_count(
    batch_response_payload,
    count,
):
    batch_response_payload["prediction_count"] = count

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_rejects_empty_predictions(
    batch_response_payload,
):
    batch_response_payload["predictions"] = []

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_supports_svm(
    batch_response_payload,
):
    batch_response_payload["model_name"] = "svm"

    for result in batch_response_payload["predictions"]:
        result["probabilities"] = None

    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    assert all(
        result.probabilities is None
        for result in response.predictions
    )


def test_batch_response_rejects_mixed_probability_availability(
    batch_response_payload,
):
    batch_response_payload["predictions"][0][
        "probabilities"
    ] = None

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_rejects_invalid_prediction(
    batch_response_payload,
):
    batch_response_payload["model_name"] = "svm"

    batch_response_payload["predictions"] = [
        {
            "prediction": "Yes",
            "probabilities": None,
        },
        {
            "prediction": "Unknown",
            "probabilities": None,
        },
    ]

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_rejects_reordered_probability_labels(
    batch_response_payload,
):
    batch_response_payload["predictions"][1][
        "probabilities"
    ].reverse()

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_rejects_probability_type_mismatch(
    batch_response_payload,
):
    batch_response_payload["class_labels"] = [0, 1]

    batch_response_payload["predictions"] = [
        {
            "prediction": 1,
            "probabilities": [
                {"label": 0, "probability": 0.2},
                {"label": 1, "probability": 0.8},
            ],
        },
        {
            "prediction": 1,
            "probabilities": [
                {"label": False, "probability": 0.3},
                {"label": 1, "probability": 0.7},
            ],
        },
    ]

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_rejects_extra_fields(
    batch_response_payload,
):
    batch_response_payload["user_id"] = uuid4()

    with pytest.raises(ValidationError):
        BatchPredictionResponse.model_validate(
            batch_response_payload
        )


def test_batch_response_json_roundtrip(
    batch_response_payload,
):
    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    restored = BatchPredictionResponse.model_validate_json(
        response.model_dump_json()
    )

    assert restored == response


def test_batch_response_serializes_strict_json(
    batch_response_payload,
):
    response = BatchPredictionResponse.model_validate(
        batch_response_payload
    )

    json.dumps(
        response.model_dump(mode="json"),
        allow_nan=False,
    )


# ============================================================
# J. Model probability capability consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
    ],
)
def test_input_schema_requires_supported_probability_capability(
    input_schema_payload,
    model_name,
):
    input_schema_payload["model_name"] = model_name

    input_schema_payload[
        "supports_probabilities"
    ] = False

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )


def test_input_schema_rejects_unsupported_svm_probability_capability(
    input_schema_payload,
):
    input_schema_payload["model_name"] = "svm"

    input_schema_payload[
        "supports_probabilities"
    ] = True

    with pytest.raises(ValidationError):
        ModelInputSchemaResponse.model_validate(
            input_schema_payload
        )
