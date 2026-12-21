
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.services import prediction as service

from app.services.registered_model import (
    RegisteredModelNotFoundError,
    InvalidModelRegistrationError,
)

from app.schemas.prediction import (
    ModelInputSchemaResponse,
    PredictionResult,
    PredictionResponse,
    BatchPredictionResponse,
)

from app.ml_engine.predictor import (
    InferenceResult,
    InvalidPredictionInputError,
    IncompatibleModelError,
    PredictionExecutionError,
)

from app.utils.model_storage import (
    ModelStorageError,
    ModelArtifactNotFoundError,
    ModelArtifactIntegrityError,
    ModelDeserializationError,
)


# ============================================================
# Reusable service fixtures
# ============================================================


@pytest.fixture
def user_id():
    return uuid4()


@pytest.fixture
def model_id():
    return uuid4()


@pytest.fixture
def db():
    session = Mock()

    session.new = set()
    session.dirty = set()
    session.deleted = set()

    return session


@pytest.fixture
def settings():
    return Mock()


@pytest.fixture
def input_schema(model_id):

    return ModelInputSchemaResponse(
        model_id=model_id,
        model_name="logistic_regression",
        version=1,
        feature_schema={
            "feature_columns": [
                "age",
                "department",
                "active",
            ],
            "numerical_columns": ["age"],
            "categorical_columns": ["department"],
            "boolean_columns": ["active"],
        },
        features=[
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
        ],
        target_column="target",
        excluded_columns=["id"],
        class_labels=["No", "Yes"],
        supports_probabilities=True,
    )


@pytest.fixture
def record():

    return {
        "age": 25,
        "department": "Engineering",
        "active": True,
    }


@pytest.fixture
def model(input_schema):

    return SimpleNamespace(
        id=input_schema.model_id,
        version=1,
        serialization_format="joblib",
        artifact_filename="a" * 32 + ".joblib",
        artifact_size_bytes=1024,
        artifact_checksum="b" * 64,
    )


@pytest.fixture
def run():
    return Mock()


@pytest.fixture
def detail(input_schema):

    return SimpleNamespace(
        id=input_schema.model_id,
        model_name=input_schema.model_name,
        version=input_schema.version,
        class_labels=input_schema.class_labels,
        training_metadata=SimpleNamespace(
            feature_schema=input_schema.feature_schema,
            target_column=input_schema.target_column,
            excluded_columns=input_schema.excluded_columns,
        ),
    )


@pytest.fixture
def context(input_schema, model):

    return service.ModelServingContext(
        input_schema=input_schema,
        artifact_filename=model.artifact_filename,
        artifact_size_bytes=model.artifact_size_bytes,
        artifact_checksum=model.artifact_checksum,
    )


@pytest.fixture
def prediction_result():

    return PredictionResult(
        prediction="Yes",
        probabilities=[
            {
                "label": "No",
                "probability": 0.2,
            },
            {
                "label": "Yes",
                "probability": 0.8,
            },
        ],
    )


@pytest.fixture
def inference_result(prediction_result):

    return InferenceResult(
        predictions=(prediction_result,),
        prediction_duration_seconds=0.01,
    )


@pytest.fixture
def mocked_execution(
    monkeypatch,
    context,
    inference_result,
):
    retrieve = Mock(return_value=context)

    loader = Mock(return_value=Mock())

    predictor = Mock(return_value=inference_result)

    monkeypatch.setattr(
        service,
        "get_model_serving_context",
        retrieve,
    )

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        loader,
    )

    monkeypatch.setattr(
        service,
        "predict_classification_batch",
        predictor,
    )

    return retrieve, loader, predictor

# ============================================================
# A. Schema discovery and metadata validation
# ============================================================


def test_build_model_input_schema(
    monkeypatch,
    model,
    run,
    detail,
    input_schema,
):
    builder = Mock(return_value=detail)

    monkeypatch.setattr(
        service,
        "build_model_detail",
        builder,
    )

    result = service.build_model_input_schema(
        model,
        run,
    )

    assert result == input_schema

    builder.assert_called_once_with(
        model=model,
        run=run,
    )


@pytest.mark.parametrize(
    "model_name,supports_probabilities",
    [
        ("logistic_regression", True),
        ("knn", True),
        ("decision_tree", True),
        ("random_forest", True),
        ("svm", False),
    ],
)
def test_schema_probability_capability(
    monkeypatch,
    model,
    run,
    detail,
    model_name,
    supports_probabilities,
):
    detail.model_name = model_name

    monkeypatch.setattr(
        service,
        "build_model_detail",
        Mock(return_value=detail),
    )

    result = service.build_model_input_schema(
        model,
        run,
    )

    assert result.model_name == model_name

    assert (
        result.supports_probabilities
        is supports_probabilities
    )


@pytest.mark.parametrize(
    "exception_type",
    [
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
        InvalidModelRegistrationError,
    ],
)
def test_invalid_metadata_is_sanitized(
    monkeypatch,
    model,
    run,
    exception_type,
):
    monkeypatch.setattr(
        service,
        "build_model_detail",
        Mock(
            side_effect=exception_type(
                "Private metadata details"
            )
        ),
    )

    with pytest.raises(
        service.InvalidPredictionMetadataError
    ) as error:

        service.build_model_input_schema(
            model,
            run,
        )

    assert "Private metadata" not in str(error.value)


def test_get_model_input_schema_enforces_ownership(
    monkeypatch,
    db,
    user_id,
    model_id,
    model,
    run,
    input_schema,
):
    ownership = Mock(
        return_value=(model, run)
    )

    builder = Mock(
        return_value=input_schema
    )

    loader = Mock()

    monkeypatch.setattr(
        service,
        "get_owned_registered_model",
        ownership,
    )

    monkeypatch.setattr(
        service,
        "build_model_input_schema",
        builder,
    )

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        loader,
    )

    result = service.get_model_input_schema(
        db,
        user_id,
        model_id,
    )

    assert result == input_schema

    ownership.assert_called_once_with(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    loader.assert_not_called()


def test_schema_discovery_rejects_unknown_model(
    monkeypatch,
    db,
    user_id,
    model_id,
):
    monkeypatch.setattr(
        service,
        "get_owned_registered_model",
        Mock(
            side_effect=RegisteredModelNotFoundError(
                "Registered model not found."
            )
        ),
    )

    with pytest.raises(RegisteredModelNotFoundError):

        service.get_model_input_schema(
            db,
            user_id,
            model_id,
        )


def test_serving_context_copies_artifact_metadata(
    monkeypatch,
    db,
    user_id,
    model_id,
    model,
    run,
    input_schema,
):
    monkeypatch.setattr(
        service,
        "get_owned_registered_model",
        Mock(return_value=(model, run)),
    )

    monkeypatch.setattr(
        service,
        "build_model_input_schema",
        Mock(return_value=input_schema),
    )

    context = service.get_model_serving_context(
        db,
        user_id,
        model_id,
    )

    assert context.input_schema == input_schema

    assert (
        context.artifact_filename
        == model.artifact_filename
    )

    assert (
        context.artifact_size_bytes
        == model.artifact_size_bytes
    )

    assert (
        context.artifact_checksum
        == model.artifact_checksum
    )


def test_serving_context_rejects_unsupported_format(
    monkeypatch,
    db,
    user_id,
    model_id,
    model,
    run,
):
    model.serialization_format = "unsupported"

    monkeypatch.setattr(
        service,
        "get_owned_registered_model",
        Mock(return_value=(model, run)),
    )

    with pytest.raises(
        service.InvalidPredictionMetadataError
    ):

        service.get_model_serving_context(
            db,
            user_id,
            model_id,
        )

# ============================================================
# B. Secure inference execution
# ============================================================


def test_execution_releases_transaction_before_loading(
    db,
    user_id,
    model_id,
    record,
    settings,
    context,
    mocked_execution,
):
    retrieve, loader, predictor = mocked_execution

    pipeline = Mock()

    def load_after_rollback(**kwargs):

        db.rollback.assert_called_once()

        return pipeline

    loader.side_effect = load_after_rollback

    schema, result = (
        service.execute_registered_model_inference(
            db=db,
            user_id=user_id,
            model_id=model_id,
            records=[record],
            settings=settings,
        )
    )

    assert schema == context.input_schema

    assert result.prediction_count == 1

    retrieve.assert_called_once_with(
        db=db,
        user_id=user_id,
        model_id=model_id,
    )

    loader.assert_called_once_with(
        artifact_filename=context.artifact_filename,
        artifact_size_bytes=context.artifact_size_bytes,
        artifact_checksum=context.artifact_checksum,
        settings=settings,
    )

    predictor.assert_called_once_with(
        pipeline=pipeline,
        records=[record],
        input_schema=context.input_schema,
    )

    db.commit.assert_not_called()


@pytest.mark.parametrize(
    "attribute",
    ["new", "dirty", "deleted"],
)
def test_execution_rejects_pending_database_changes(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    attribute,
):
    retrieve, loader, predictor = mocked_execution

    setattr(db, attribute, {object()})

    with pytest.raises(service.PredictionServiceError):

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [record],
            settings,
        )

    retrieve.assert_not_called()
    loader.assert_not_called()
    predictor.assert_not_called()

    db.rollback.assert_not_called()


@pytest.mark.parametrize(
    "exception_type",
    [
        RegisteredModelNotFoundError,
        service.InvalidPredictionMetadataError,
    ],
)
def test_metadata_failure_prevents_artifact_loading(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    exception_type,
):
    retrieve, loader, predictor = mocked_execution

    retrieve.side_effect = exception_type(
        "Metadata retrieval failed."
    )

    with pytest.raises(exception_type):

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [record],
            settings,
        )

    db.rollback.assert_called_once()

    loader.assert_not_called()
    predictor.assert_not_called()


@pytest.mark.parametrize(
    "invalid_record",
    [
        {},
        {"age": 25},
        {
            "age": "25",
            "department": "HR",
            "active": True,
        },
        {
            "age": 25,
            "department": "HR",
            "active": 1,
        },
        {
            "age": 25,
            "department": "HR",
            "active": True,
            "target": "Yes",
        },
    ],
)
def test_invalid_input_prevents_artifact_loading(
    db,
    user_id,
    model_id,
    settings,
    mocked_execution,
    invalid_record,
):
    retrieve, loader, predictor = mocked_execution

    with pytest.raises(InvalidPredictionInputError):

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [invalid_record],
            settings,
        )

    db.rollback.assert_called_once()

    loader.assert_not_called()
    predictor.assert_not_called()


# ============================================================
# C. Storage and inference failures
# ============================================================


@pytest.mark.parametrize(
    "exception_type",
    [
        ModelStorageError,
        ModelArtifactNotFoundError,
        ModelArtifactIntegrityError,
        ModelDeserializationError,
        OSError,
    ],
)
def test_artifact_failure_is_sanitized(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    exception_type,
):
    retrieve, loader, predictor = mocked_execution

    loader.side_effect = exception_type(
        "Private path: /internal/storage/model.joblib"
    )

    with pytest.raises(
        service.PredictionArtifactUnavailableError
    ) as error:

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [record],
            settings,
        )

    assert "/internal/storage" not in str(error.value)

    predictor.assert_not_called()

    db.rollback.assert_called_once()


@pytest.mark.parametrize(
    "engine_exception,service_exception",
    [
        (
            IncompatibleModelError,
            service.PredictionArtifactUnavailableError,
        ),
        (
            PredictionExecutionError,
            service.RegisteredModelInferenceError,
        ),
    ],
)
def test_inference_failure_is_sanitized(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    engine_exception,
    service_exception,
):
    retrieve, loader, predictor = mocked_execution

    predictor.side_effect = engine_exception(
        "Private estimator details"
    )

    with pytest.raises(service_exception) as error:

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [record],
            settings,
        )

    assert "Private estimator" not in str(error.value)


@pytest.mark.parametrize(
    "stage",
    ["loader", "predictor"],
)
def test_memory_error_is_not_swallowed(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    stage,
):
    retrieve, loader, predictor = mocked_execution

    target = (
        loader if stage == "loader"
        else predictor
    )

    target.side_effect = MemoryError()

    with pytest.raises(MemoryError):

        service.execute_registered_model_inference(
            db,
            user_id,
            model_id,
            [record],
            settings,
        )


# ============================================================
# D. Single and batch prediction responses
# ============================================================


def test_single_prediction_response(
    db,
    user_id,
    model_id,
    record,
    settings,
    input_schema,
    prediction_result,
    mocked_execution,
):
    response = service.predict_registered_model(
        db,
        user_id,
        model_id,
        record,
        settings,
    )

    assert isinstance(response, PredictionResponse)

    assert response.model_id == model_id

    assert response.model_name == input_schema.model_name

    assert response.version == input_schema.version

    assert response.class_labels == input_schema.class_labels

    assert response.result == prediction_result

    assert response.prediction_duration_seconds == 0.01


def test_batch_prediction_response(
    db,
    user_id,
    model_id,
    record,
    settings,
    prediction_result,
    mocked_execution,
):
    retrieve, loader, predictor = mocked_execution

    predictor.return_value = InferenceResult(
        predictions=(
            prediction_result,
            prediction_result,
        ),
        prediction_duration_seconds=0.02,
    )

    response = service.predict_registered_model_batch(
        db,
        user_id,
        model_id,
        [record, record],
        settings,
    )

    assert isinstance(response, BatchPredictionResponse)

    assert response.prediction_count == 2

    assert response.predictions == [
        prediction_result,
        prediction_result,
    ]

    assert response.prediction_duration_seconds == 0.02


@pytest.mark.parametrize(
    "count",
    [0, 2],
)
def test_single_prediction_rejects_invalid_result_count(
    db,
    user_id,
    model_id,
    record,
    settings,
    prediction_result,
    mocked_execution,
    count,
):
    retrieve, loader, predictor = mocked_execution

    predictor.return_value = InferenceResult(
        predictions=(prediction_result,) * count,
        prediction_duration_seconds=0.01,
    )

    with pytest.raises(
        service.RegisteredModelInferenceError
    ):

        service.predict_registered_model(
            db,
            user_id,
            model_id,
            record,
            settings,
        )


def test_batch_prediction_rejects_invalid_result_count(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
):
    with pytest.raises(
        service.RegisteredModelInferenceError
    ):

        service.predict_registered_model_batch(
            db,
            user_id,
            model_id,
            [record, record],
            settings,
        )


@pytest.mark.parametrize(
    "batch",
    [False, True],
)
def test_invalid_response_is_sanitized(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
    batch,
):
    retrieve, loader, predictor = mocked_execution

    invalid_result = PredictionResult(
        prediction="Unknown",
        probabilities=None,
    )

    predictor.return_value = InferenceResult(
        predictions=(invalid_result,),
        prediction_duration_seconds=0.01,
    )

    with pytest.raises(
        service.RegisteredModelInferenceError
    ):

        if batch:

            service.predict_registered_model_batch(
                db,
                user_id,
                model_id,
                [record],
                settings,
            )

        else:

            service.predict_registered_model(
                db,
                user_id,
                model_id,
                record,
                settings,
            )


def test_response_does_not_expose_artifact_metadata(
    db,
    user_id,
    model_id,
    record,
    settings,
    mocked_execution,
):
    response = service.predict_registered_model(
        db,
        user_id,
        model_id,
        record,
        settings,
    )

    payload = response.model_dump()

    assert "artifact_filename" not in payload
    assert "artifact_checksum" not in payload
    assert "artifact_size_bytes" not in payload
    assert "storage_path" not in payload
