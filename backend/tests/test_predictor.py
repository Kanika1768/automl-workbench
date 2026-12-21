
from copy import deepcopy
from uuid import uuid4

import numpy as np
import pandas as pd
import pytest

from sklearn.datasets import load_iris

from app.ml_engine.data_splitter import FeatureSchema

from app.ml_engine.model_registry import (
    build_estimator,
    get_model_metadata,
)

from app.ml_engine.preprocessing import (
    build_model_pipeline,
)

from app.schemas.preprocessing import PreprocessingConfig

from app.schemas.training import (
    TrainingConfig,
    SUPPORTED_MODELS,
)

from app.schemas.prediction import (
    MAX_BATCH_SIZE,
    ModelInputSchemaResponse,
)

from app.ml_engine.predictor import (
    InvalidPredictionInputError,
    IncompatibleModelError,
    PredictionExecutionError,
    validate_feature_value,
    validate_prediction_record,
    build_prediction_dataframe,
    validate_pipeline_compatibility,
    normalize_predictions,
    normalize_probability_matrix,
    predict_classification,
    predict_classification_batch,
)


# ============================================================
# Reusable fixtures
# ============================================================


def make_input_schema(
    schema,
    model_name,
    class_labels,
):
    feature_types = {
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

    return ModelInputSchemaResponse(
        model_id=uuid4(),
        model_name=model_name,
        version=1,
        feature_schema={
            "feature_columns": schema.feature_columns,
            "numerical_columns": schema.numerical_columns,
            "categorical_columns": schema.categorical_columns,
            "boolean_columns": schema.boolean_columns,
        },
        features=[
            {
                "name": name,
                "feature_type": feature_types[name],
            }
            for name in schema.feature_columns
        ],
        target_column="target",
        excluded_columns=[],
        class_labels=class_labels,
        supports_probabilities=get_model_metadata(
            model_name
        ).supports_predict_proba,
    )


@pytest.fixture
def mixed_feature_schema():

    return FeatureSchema(
        feature_columns=(
            "age",
            "department",
            "active",
            "salary",
        ),
        numerical_columns=("age", "salary"),
        categorical_columns=("department",),
        boolean_columns=("active",),
    )


@pytest.fixture
def mixed_input_schema(mixed_feature_schema):

    return make_input_schema(
        schema=mixed_feature_schema,
        model_name="logistic_regression",
        class_labels=["No", "Yes"],
    )


@pytest.fixture
def valid_record():

    return {
        "age": 25,
        "department": "Engineering",
        "active": True,
        "salary": 50000,
    }


@pytest.fixture(scope="module")
def iris_data():

    dataset = load_iris(as_frame=True)

    X = dataset.data
    y = dataset.target

    columns = tuple(X.columns)

    schema = FeatureSchema(
        feature_columns=columns,
        numerical_columns=columns,
        categorical_columns=(),
        boolean_columns=(),
    )

    return X, y, schema


@pytest.fixture(
    scope="module",
    params=SUPPORTED_MODELS,
)
def fitted_iris_model(request, iris_data):

    X, y, schema = iris_data

    model_name = request.param

    pipeline = build_model_pipeline(
        estimator=build_estimator(
            model_name=model_name,
            config=TrainingConfig(),
        ),
        schema=schema,
        config=PreprocessingConfig(),
    )

    pipeline.fit(X, y)

    input_schema = make_input_schema(
        schema=schema,
        model_name=model_name,
        class_labels=pipeline.classes_.tolist(),
    )

    records = X.iloc[
        [0, 25, 50, 75, 100, 125]
    ].to_dict(orient="records")

    return pipeline, input_schema, records


@pytest.fixture
def fitted_mixed_model(mixed_feature_schema):

    X = pd.DataFrame(
        {
            "age": [
                22, 25, 28, 31, 35, 40,
                45, 50, 55, 60, None, 42,
            ],
            "department": [
                "Engineering", "Sales",
                "Engineering", "Sales",
                "HR", "Engineering",
                "HR", "Sales",
                "Engineering", "HR",
                None, "Sales",
            ],
            "active": [
                True, False, True, False,
                True, False, True, False,
                True, False, None, True,
            ],
            "salary": [
                30000, 35000, 40000, 45000,
                50000, 55000, 60000, 65000,
                70000, 75000, 45000, None,
            ],
        }
    )

    y = pd.Series(
        ["No", "Yes"] * 6
    )

    pipeline = build_model_pipeline(
        estimator=build_estimator(
            model_name="logistic_regression",
            config=TrainingConfig(),
        ),
        schema=mixed_feature_schema,
        config=PreprocessingConfig(),
    )

    pipeline.fit(X, y)

    input_schema = make_input_schema(
        schema=mixed_feature_schema,
        model_name="logistic_regression",
        class_labels=pipeline.classes_.tolist(),
    )

    return pipeline, input_schema


# ============================================================
# A. Individual feature validation
# ============================================================


@pytest.mark.parametrize(
    "value,feature_type,expected",
    [
        (25, "numerical", 25.0),
        (25.5, "numerical", 25.5),
        (-100, "numerical", -100.0),
        (0, "numerical", 0.0),
        ("Engineering", "categorical", "Engineering"),
        ("001", "categorical", "001"),
        ("", "categorical", ""),
        ("  HR  ", "categorical", "  HR  "),
        (True, "boolean", True),
        (False, "boolean", False),
        (None, "numerical", None),
        (None, "categorical", None),
        (None, "boolean", None),
    ],
)
def test_validate_feature_value(
    value,
    feature_type,
    expected,
):
    result = validate_feature_value(
        value=value,
        feature_name="example",
        feature_type=feature_type,
        record_index=0,
    )

    assert result == expected
    assert type(result) is type(expected)


@pytest.mark.parametrize(
    "value,feature_type",
    [
        ("25", "numerical"),
        (True, "numerical"),
        (False, "numerical"),
        (float("nan"), "numerical"),
        (float("inf"), "numerical"),
        (float("-inf"), "numerical"),
        (10**400, "numerical"),
        ([], "numerical"),
        ({}, "numerical"),
        (25, "categorical"),
        (True, "categorical"),
        (1.5, "categorical"),
        (1, "boolean"),
        (0, "boolean"),
        ("true", "boolean"),
        ("false", "boolean"),
        (1.0, "boolean"),
    ],
)
def test_validate_feature_value_rejects_invalid_types(
    value,
    feature_type,
):
    with pytest.raises(InvalidPredictionInputError):

        validate_feature_value(
            value=value,
            feature_name="example",
            feature_type=feature_type,
            record_index=0,
        )


def test_validate_feature_value_rejects_unknown_type():

    with pytest.raises(IncompatibleModelError):

        validate_feature_value(
            value=10,
            feature_name="example",
            feature_type="unsupported",
            record_index=0,
        )



# ============================================================
# B. Prediction record validation
# ============================================================


def test_validate_prediction_record(
    valid_record,
    mixed_input_schema,
):
    result = validate_prediction_record(
        valid_record,
        mixed_input_schema,
    )

    assert result == valid_record
    assert type(result["age"]) is float
    assert type(result["salary"]) is float
    assert type(result["active"]) is bool


def test_record_preserves_training_feature_order(
    valid_record,
    mixed_input_schema,
):
    reordered = dict(
        reversed(list(valid_record.items()))
    )

    result = validate_prediction_record(
        reordered,
        mixed_input_schema,
    )

    assert list(result) == [
        "age",
        "department",
        "active",
        "salary",
    ]


@pytest.mark.parametrize(
    "feature",
    ["age", "department", "active", "salary"],
)
def test_record_rejects_missing_feature(
    valid_record,
    mixed_input_schema,
    feature,
):
    del valid_record[feature]

    with pytest.raises(
        InvalidPredictionInputError,
        match="missing required features",
    ):
        validate_prediction_record(
            valid_record,
            mixed_input_schema,
        )


@pytest.mark.parametrize(
    "feature",
    ["target", "unexpected", "Age", "age "],
)
def test_record_rejects_unexpected_feature(
    valid_record,
    mixed_input_schema,
    feature,
):
    valid_record[feature] = 1

    with pytest.raises(
        InvalidPredictionInputError,
        match="unexpected input features",
    ):
        validate_prediction_record(
            valid_record,
            mixed_input_schema,
        )


@pytest.mark.parametrize(
    "feature,value",
    [
        ("age", "25"),
        ("age", True),
        ("salary", float("inf")),
        ("department", 100),
        ("active", 1),
        ("active", "true"),
    ],
)
def test_record_rejects_invalid_feature_value(
    valid_record,
    mixed_input_schema,
    feature,
    value,
):
    valid_record[feature] = value

    with pytest.raises(InvalidPredictionInputError):

        validate_prediction_record(
            valid_record,
            mixed_input_schema,
        )


def test_record_accepts_all_null_features(
    valid_record,
    mixed_input_schema,
):
    record = {
        name: None
        for name in valid_record
    }

    result = validate_prediction_record(
        record,
        mixed_input_schema,
    )

    assert result == record


def test_record_accepts_unseen_category(
    valid_record,
    mixed_input_schema,
):
    valid_record["department"] = "Research"

    result = validate_prediction_record(
        valid_record,
        mixed_input_schema,
    )

    assert result["department"] == "Research"


def test_record_does_not_mutate_input(
    valid_record,
    mixed_input_schema,
):
    original = deepcopy(valid_record)

    validate_prediction_record(
        valid_record,
        mixed_input_schema,
    )

    assert valid_record == original
    assert type(valid_record["age"]) is int


@pytest.mark.parametrize(
    "record",
    [None, [], "invalid", 25, {}],
)
def test_record_rejects_invalid_structure(
    record,
    mixed_input_schema,
):
    with pytest.raises(InvalidPredictionInputError):

        validate_prediction_record(
            record,
            mixed_input_schema,
        )


# ============================================================
# C. Prediction DataFrame construction
# ============================================================


def test_dataframe_has_correct_shape(
    valid_record,
    mixed_input_schema,
):
    dataframe = build_prediction_dataframe(
        [valid_record],
        mixed_input_schema,
    )

    assert dataframe.shape == (1, 4)


def test_dataframe_preserves_feature_order(
    valid_record,
    mixed_input_schema,
):
    reordered = dict(
        reversed(list(valid_record.items()))
    )

    dataframe = build_prediction_dataframe(
        [reordered],
        mixed_input_schema,
    )

    assert tuple(dataframe.columns) == (
        mixed_input_schema.feature_schema.feature_columns
    )


def test_dataframe_preserves_expected_dtypes(
    valid_record,
    mixed_input_schema,
):
    dataframe = build_prediction_dataframe(
        [valid_record],
        mixed_input_schema,
    )

    assert dataframe["age"].dtype == np.dtype("float64")
    assert dataframe["salary"].dtype == np.dtype("float64")

    assert dataframe["department"].dtype == np.dtype("object")
    assert dataframe["active"].dtype == np.dtype("object")


def test_dataframe_preserves_boolean_values(
    valid_record,
    mixed_input_schema,
):
    second = {
        **valid_record,
        "active": False,
    }

    third = {
        **valid_record,
        "active": None,
    }

    dataframe = build_prediction_dataframe(
        [valid_record, second, third],
        mixed_input_schema,
    )

    assert dataframe["active"].tolist() == [
        True, False, None
    ]

    assert type(dataframe["active"].iloc[0]) is bool
    assert type(dataframe["active"].iloc[1]) is bool


def test_dataframe_handles_null_values(
    valid_record,
    mixed_input_schema,
):
    record = {
        name: None
        for name in valid_record
    }

    dataframe = build_prediction_dataframe(
        [record],
        mixed_input_schema,
    )

    assert dataframe.isna().all().all()


def test_dataframe_preserves_record_order(
    valid_record,
    mixed_input_schema,
):
    records = [
        {**valid_record, "age": age}
        for age in [50, 20, 35]
    ]

    dataframe = build_prediction_dataframe(
        records,
        mixed_input_schema,
    )

    assert dataframe["age"].tolist() == [
        50.0, 20.0, 35.0
    ]


def test_dataframe_accepts_maximum_batch(
    valid_record,
    mixed_input_schema,
):
    dataframe = build_prediction_dataframe(
        [valid_record] * MAX_BATCH_SIZE,
        mixed_input_schema,
    )

    assert dataframe.shape == (
        MAX_BATCH_SIZE,
        4,
    )


def test_dataframe_rejects_oversized_batch(
    valid_record,
    mixed_input_schema,
):
    with pytest.raises(InvalidPredictionInputError):

        build_prediction_dataframe(
            [valid_record] * (MAX_BATCH_SIZE + 1),
            mixed_input_schema,
        )


@pytest.mark.parametrize(
    "records",
    [[], None, {}, "invalid", 25, ()],
)
def test_dataframe_rejects_invalid_batch(
    records,
    mixed_input_schema,
):
    with pytest.raises(InvalidPredictionInputError):

        build_prediction_dataframe(
            records,
            mixed_input_schema,
        )


def test_dataframe_rejects_invalid_record_in_batch(
    valid_record,
    mixed_input_schema,
):
    records = [
        valid_record,
        {
            **valid_record,
            "active": "invalid",
        },
    ]

    with pytest.raises(
        InvalidPredictionInputError,
        match="Record 1",
    ):
        build_prediction_dataframe(
            records,
            mixed_input_schema,
        )


def test_dataframe_does_not_mutate_records(
    valid_record,
    mixed_input_schema,
):
    records = [valid_record]
    original = deepcopy(records)

    build_prediction_dataframe(
        records,
        mixed_input_schema,
    )

    assert records == original



# ============================================================
# D. Actual inference across supported algorithms
# ============================================================


def test_fitted_pipeline_is_compatible(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    validate_pipeline_compatibility(
        pipeline,
        schema,
    )


def test_batch_predictions_match_sklearn(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    dataframe = build_prediction_dataframe(
        records,
        schema,
    )

    expected = pipeline.predict(dataframe)

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    actual = [
        item.prediction
        for item in result.predictions
    ]

    assert actual == expected.tolist()
    assert result.prediction_count == len(records)


def test_batch_probabilities_match_sklearn(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    if not schema.supports_probabilities:

        assert all(
            item.probabilities is None
            for item in result.predictions
        )

        return

    dataframe = build_prediction_dataframe(
        records,
        schema,
    )

    expected = pipeline.predict_proba(dataframe)

    actual = [
        [
            item.probability
            for item in prediction.probabilities
        ]
        for prediction in result.predictions
    ]

    np.testing.assert_allclose(
        actual,
        expected,
    )


def test_probability_labels_preserve_class_order(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    for prediction in result.predictions:

        if schema.supports_probabilities:

            labels = [
                item.label
                for item in prediction.probabilities
            ]

            assert labels == schema.class_labels

        else:

            assert prediction.probabilities is None


def test_single_prediction_matches_batch(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    batch = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    for index, record in enumerate(records):

        single = predict_classification(
            pipeline,
            record,
            schema,
        )

        assert single.prediction_count == 1

        actual = single.predictions[0]
        expected = batch.predictions[index]

        assert actual.prediction == expected.prediction

        if schema.supports_probabilities:

            np.testing.assert_allclose(
                [
                    p.probability
                    for p in actual.probabilities
                ],
                [
                    p.probability
                    for p in expected.probabilities
                ],
                rtol=1e-7,
                atol=1e-12,
            )

        else:

            assert actual.probabilities is None


def test_inference_duration_is_valid(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    assert np.isfinite(
        result.prediction_duration_seconds
    )

    assert result.prediction_duration_seconds >= 0


def test_inference_accepts_missing_numerical_values(
    fitted_iris_model,
):
    pipeline, schema, records = fitted_iris_model

    record = {
        **records[0],
        schema.features[0].name: None,
    }

    result = predict_classification(
        pipeline,
        record,
        schema,
    )

    assert result.prediction_count == 1

    assert (
        result.predictions[0].prediction
        in schema.class_labels
    )


def test_inference_does_not_refit_pipeline(
    fitted_iris_model,
    monkeypatch,
):
    pipeline, schema, records = fitted_iris_model

    def forbidden_fit(*args, **kwargs):

        pytest.fail(
            "Inference must not refit the model."
        )

    preprocessor = pipeline.named_steps["preprocessor"]
    estimator = pipeline.named_steps["model"]

    monkeypatch.setattr(
        pipeline,
        "fit",
        forbidden_fit,
    )

    monkeypatch.setattr(
        preprocessor,
        "fit",
        forbidden_fit,
    )

    monkeypatch.setattr(
        preprocessor,
        "fit_transform",
        forbidden_fit,
    )

    monkeypatch.setattr(
        estimator,
        "fit",
        forbidden_fit,
    )

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    assert result.prediction_count == len(records)



# ============================================================
# E. Mixed feature inference
# ============================================================


def test_mixed_feature_prediction(
    fitted_mixed_model,
    valid_record,
):
    pipeline, schema = fitted_mixed_model

    result = predict_classification(
        pipeline,
        valid_record,
        schema,
    )

    assert result.prediction_count == 1

    assert result.predictions[0].prediction in [
        "No", "Yes"
    ]


@pytest.mark.parametrize(
    "feature",
    ["age", "department", "active", "salary"],
)
def test_mixed_model_handles_missing_values(
    fitted_mixed_model,
    valid_record,
    feature,
):
    pipeline, schema = fitted_mixed_model

    valid_record[feature] = None

    result = predict_classification(
        pipeline,
        valid_record,
        schema,
    )

    assert result.prediction_count == 1


def test_mixed_model_handles_all_missing_values(
    fitted_mixed_model,
    valid_record,
):
    pipeline, schema = fitted_mixed_model

    record = {
        name: None
        for name in valid_record
    }

    result = predict_classification(
        pipeline,
        record,
        schema,
    )

    assert result.prediction_count == 1


def test_mixed_model_handles_unseen_category(
    fitted_mixed_model,
    valid_record,
):
    pipeline, schema = fitted_mixed_model

    valid_record["department"] = "Research"

    result = predict_classification(
        pipeline,
        valid_record,
        schema,
    )

    assert result.prediction_count == 1


def test_mixed_batch_matches_direct_pipeline(
    fitted_mixed_model,
    valid_record,
):
    pipeline, schema = fitted_mixed_model

    records = [
        valid_record,
        {
            **valid_record,
            "department": "Research",
        },
        {
            **valid_record,
            "age": None,
            "active": None,
        },
        {
            **valid_record,
            "active": False,
            "salary": None,
        },
    ]

    dataframe = build_prediction_dataframe(
        records,
        schema,
    )

    expected_predictions = pipeline.predict(
        dataframe
    )

    expected_probabilities = pipeline.predict_proba(
        dataframe
    )

    result = predict_classification_batch(
        pipeline,
        records,
        schema,
    )

    assert [
        item.prediction
        for item in result.predictions
    ] == expected_predictions.tolist()

    np.testing.assert_allclose(
        [
            [
                p.probability
                for p in item.probabilities
            ]
            for item in result.predictions
        ],
        expected_probabilities,
    )

# ============================================================
# F. Pipeline compatibility validation
# ============================================================


def test_rejects_invalid_pipeline(
    mixed_input_schema,
):
    with pytest.raises(IncompatibleModelError):

        validate_pipeline_compatibility(
            None,
            mixed_input_schema,
        )


def test_rejects_unfitted_pipeline(
    mixed_feature_schema,
    mixed_input_schema,
):
    pipeline = build_model_pipeline(
        estimator=build_estimator(
            model_name="logistic_regression",
            config=TrainingConfig(),
        ),
        schema=mixed_feature_schema,
        config=PreprocessingConfig(),
    )

    with pytest.raises(IncompatibleModelError):

        validate_pipeline_compatibility(
            pipeline,
            mixed_input_schema,
        )


def test_rejects_incorrect_registered_algorithm(
    fitted_mixed_model,
):
    pipeline, schema = fitted_mixed_model

    payload = schema.model_dump()

    payload["model_name"] = "random_forest"

    incorrect_schema = (
        ModelInputSchemaResponse.model_validate(
            payload
        )
    )

    with pytest.raises(
        IncompatibleModelError,
        match="registered algorithm",
    ):
        validate_pipeline_compatibility(
            pipeline,
            incorrect_schema,
        )


def test_rejects_incorrect_feature_order(
    fitted_mixed_model,
):
    pipeline, schema = fitted_mixed_model

    payload = schema.model_dump()

    payload["feature_schema"]["feature_columns"] = (
        tuple(
            reversed(
                schema.feature_schema.feature_columns
            )
        )
    )

    payload["features"].reverse()

    incorrect_schema = (
        ModelInputSchemaResponse.model_validate(
            payload
        )
    )

    with pytest.raises(
        IncompatibleModelError,
        match="feature names",
    ):
        validate_pipeline_compatibility(
            pipeline,
            incorrect_schema,
        )


def test_rejects_incorrect_preprocessing_groups(
    fitted_mixed_model,
):
    pipeline, schema = fitted_mixed_model

    payload = schema.model_dump()

    payload["feature_schema"]["numerical_columns"] = (
        "age",
        "department",
        "salary",
    )

    payload["feature_schema"]["categorical_columns"] = ()

    for feature in payload["features"]:

        if feature["name"] == "department":

            feature["feature_type"] = "numerical"

    incorrect_schema = (
        ModelInputSchemaResponse.model_validate(
            payload
        )
    )

    with pytest.raises(
        IncompatibleModelError,
        match="preprocessing groups",
    ):
        validate_pipeline_compatibility(
            pipeline,
            incorrect_schema,
        )


@pytest.mark.parametrize(
    "labels",
    [
        ["Yes", "No"],
        ["No", "Unknown"],
        ["No", "Yes", "Unknown"],
        [0, 1],
    ],
)
def test_rejects_incorrect_registered_classes(
    fitted_mixed_model,
    labels,
):
    pipeline, schema = fitted_mixed_model

    payload = schema.model_dump()

    payload["class_labels"] = labels

    incorrect_schema = (
        ModelInputSchemaResponse.model_validate(
            payload
        )
    )

    with pytest.raises(
        IncompatibleModelError,
        match="class labels",
    ):
        validate_pipeline_compatibility(
            pipeline,
            incorrect_schema,
        )


def test_rejects_missing_probability_capability(
    fitted_mixed_model,
    monkeypatch,
):
    pipeline, schema = fitted_mixed_model

    monkeypatch.setattr(
        pipeline,
        "predict_proba",
        None,
    )

    with pytest.raises(
        IncompatibleModelError,
        match="probability capability",
    ):
        validate_pipeline_compatibility(
            pipeline,
            schema,
        )


# ============================================================
# G. Prediction output normalization
# ============================================================


@pytest.mark.parametrize(
    "raw,labels,expected_type",
    [
        (
            np.array([0, 1], dtype=np.int64),
            [0, 1],
            int,
        ),
        (
            np.array([False, True], dtype=np.bool_),
            [False, True],
            bool,
        ),
        (
            np.array(["No", "Yes"]),
            ["No", "Yes"],
            str,
        ),
        (
            np.array([0.5, 1.5], dtype=np.float64),
            [0.5, 1.5],
            float,
        ),
    ],
)
def test_normalize_predictions_preserves_types(
    raw,
    labels,
    expected_type,
):
    result = normalize_predictions(
        raw_predictions=raw,
        expected_count=2,
        class_labels=labels,
    )

    assert result == labels

    assert all(
        type(label) is expected_type
        for label in result
    )


@pytest.mark.parametrize(
    "raw",
    [
        [],
        [0],
        [0, 1, 0],
        [[0], [1]],
        [0, 2],
        [False, True],
        [0.0, 1.0],
        ["0", "1"],
        [None, 1],
        [float("nan"), 1],
        [float("inf"), 1],
    ],
)
def test_normalize_predictions_rejects_invalid_output(
    raw,
):
    with pytest.raises(PredictionExecutionError):

        normalize_predictions(
            raw_predictions=raw,
            expected_count=2,
            class_labels=[0, 1],
        )


# ============================================================
# H. Probability output normalization
# ============================================================


def test_normalize_valid_probability_matrix():

    result = normalize_probability_matrix(
        raw_probabilities=np.array(
            [
                [0.8, 0.2],
                [0.1, 0.9],
            ]
        ),
        expected_count=2,
        class_labels=["No", "Yes"],
    )

    assert len(result) == 2

    assert [
        item.label
        for item in result[0]
    ] == ["No", "Yes"]

    assert [
        item.probability
        for item in result[0]
    ] == [0.8, 0.2]


@pytest.mark.parametrize(
    "raw",
    [
        [],
        [0.5, 0.5],
        [[0.5, 0.5]],
        [[0.2, 0.3, 0.5]] * 2,
        [[0.5, 0.5]] * 3,
        [[-0.1, 1.1]] * 2,
        [[1.1, -0.1]] * 2,
        [[0.2, 0.2]] * 2,
        [[0.8, 0.8]] * 2,
        [[float("nan"), 0.5]] * 2,
        [[float("inf"), 0.5]] * 2,
        [[float("-inf"), 0.5]] * 2,
        [["0.5", "0.5"]] * 2,
        [[True, False]] * 2,
        [[None, 0.5]] * 2,
        [[0.5 + 0j, 0.5 + 0j]] * 2,
    ],
)
def test_normalize_rejects_invalid_probability_matrix(
    raw,
):
    with pytest.raises(PredictionExecutionError):

        normalize_probability_matrix(
            raw_probabilities=raw,
            expected_count=2,
            class_labels=["No", "Yes"],
        )


def test_probability_normalization_accepts_rounding():

    result = normalize_probability_matrix(
        raw_probabilities=[
            [0.4, 0.6000001],
        ],
        expected_count=1,
        class_labels=[0, 1],
    )

    assert len(result) == 1


def test_probability_normalization_supports_multiclass():

    result = normalize_probability_matrix(
        raw_probabilities=[
            [0.2, 0.3, 0.5],
        ],
        expected_count=1,
        class_labels=[0, 1, 2],
    )

    assert [
        item.label
        for item in result[0]
    ] == [0, 1, 2]

# ============================================================
# I. Inference execution failure handling
# ============================================================


@pytest.mark.parametrize(
    "method",
    ["predict", "predict_proba"],
)
def test_inference_handles_estimator_failure(
    fitted_mixed_model,
    valid_record,
    monkeypatch,
    method,
):
    pipeline, schema = fitted_mixed_model

    def failing_method(*args, **kwargs):

        raise RuntimeError(
            "Internal estimator failure: private details"
        )

    monkeypatch.setattr(
        pipeline,
        method,
        failing_method,
    )

    with pytest.raises(
        PredictionExecutionError,
    ) as error:

        predict_classification(
            pipeline,
            valid_record,
            schema,
        )

    assert "private details" not in str(error.value)


def test_inference_rejects_invalid_prediction_output(
    fitted_mixed_model,
    valid_record,
    monkeypatch,
):
    pipeline, schema = fitted_mixed_model

    monkeypatch.setattr(
        pipeline,
        "predict",
        lambda dataframe: np.array(["Unknown"]),
    )

    with pytest.raises(PredictionExecutionError):

        predict_classification(
            pipeline,
            valid_record,
            schema,
        )


def test_inference_rejects_invalid_probability_output(
    fitted_mixed_model,
    valid_record,
    monkeypatch,
):
    pipeline, schema = fitted_mixed_model

    monkeypatch.setattr(
        pipeline,
        "predict_proba",
        lambda dataframe: np.array(
            [[0.8, 0.8]]
        ),
    )

    with pytest.raises(PredictionExecutionError):

        predict_classification(
            pipeline,
            valid_record,
            schema,
        )


def test_invalid_batch_does_not_execute_prediction(
    fitted_mixed_model,
    valid_record,
    monkeypatch,
):
    pipeline, schema = fitted_mixed_model

    def forbidden_prediction(*args, **kwargs):

        pytest.fail(
            "Invalid input must not reach the classifier."
        )

    monkeypatch.setattr(
        pipeline,
        "predict",
        forbidden_prediction,
    )

    monkeypatch.setattr(
        pipeline,
        "predict_proba",
        forbidden_prediction,
    )

    records = [
        valid_record,
        {
            **valid_record,
            "age": "invalid",
        },
    ]

    with pytest.raises(InvalidPredictionInputError):

        predict_classification_batch(
            pipeline,
            records,
            schema,
        )


def test_inference_does_not_swallow_memory_error(
    fitted_mixed_model,
    valid_record,
    monkeypatch,
):
    pipeline, schema = fitted_mixed_model

    def failing_prediction(*args, **kwargs):

        raise MemoryError()

    monkeypatch.setattr(
        pipeline,
        "predict",
        failing_prediction,
    )

    with pytest.raises(MemoryError):

        predict_classification(
            pipeline,
            valid_record,
            schema,
        )


def test_actual_inference_accepts_maximum_batch(
    fitted_mixed_model,
    valid_record,
):
    pipeline, schema = fitted_mixed_model

    result = predict_classification_batch(
        pipeline,
        [valid_record] * MAX_BATCH_SIZE,
        schema,
    )

    assert result.prediction_count == MAX_BATCH_SIZE

    assert all(
        item.prediction == result.predictions[0].prediction
        for item in result.predictions
    )
