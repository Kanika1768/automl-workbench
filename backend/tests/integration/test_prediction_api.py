
"""Integration tests for authenticated model serving APIs."""

from uuid import uuid4

import numpy as np
import pytest

from sklearn.datasets import load_iris
from sqlalchemy.exc import SQLAlchemyError

from app.services import prediction as prediction_service

from app.schemas.prediction import (
    ModelInputSchemaResponse,
    PredictionResponse,
    BatchPredictionResponse,
)

from app.ml_engine.predictor import (
    build_prediction_dataframe,
)

from app.utils.model_storage import (
    load_model_artifact,
)

from test_registered_model_api import (
    dataset_settings,
    client,
    owner,
    other_user,
    uploaded_dataset,
    experiment,
    successful_run,
    registered_model,
    artifact_path,
    model_url,
    make_configuration,
    create_experiment_request,
    execute_training_request,
    assert_no_cache,
    assert_error_response,
)


pytestmark = pytest.mark.integration

MODEL_PREFIX = "/api/v1/models"


# ============================================================
# Prediction fixtures
# ============================================================


@pytest.fixture
def prediction_records():

    dataframe = load_iris(as_frame=True).frame

    return (
        dataframe
        .drop(columns=["target"])
        .iloc[[0, 50, 100]]
        .to_dict(orient="records")
    )


@pytest.fixture
def prediction_record(prediction_records):

    return prediction_records[0]


@pytest.fixture
def loaded_pipeline(
    registered_model,
    dataset_settings,
):

    return load_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        settings=dataset_settings,
    )


def make_prediction_request(
    client,
    model_url,
    headers,
    operation,
    records,
):

    if operation == "schema":

        return client.get(
            f"{model_url}/schema",
            headers=headers,
        )

    if operation == "single":

        return client.post(
            f"{model_url}/predict",
            headers=headers,
            json={
                "features": records[0],
            },
        )

    if operation == "batch":

        return client.post(
            f"{model_url}/predict/batch",
            headers=headers,
            json={
                "records": records,
            },
        )

    raise ValueError("Unsupported test operation.")

# ============================================================
# A. Authentication and authorization
# ============================================================


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
        {"Authorization": "Basic invalid-token"},
    ],
)
def test_prediction_requires_authentication(
    client,
    prediction_records,
    operation,
    headers,
):

    response = make_prediction_request(
        client=client,
        model_url=f"{MODEL_PREFIX}/{uuid4()}",
        headers=headers,
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )

    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
def test_foreign_model_access_is_rejected(
    client,
    other_user,
    model_url,
    prediction_records,
    monkeypatch,
    operation,
):

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Unauthorized request reached artifact loading."
        )

    monkeypatch.setattr(
        prediction_service,
        "load_model_artifact",
        forbidden_loader,
    )

    response = make_prediction_request(
        client=client,
        model_url=model_url,
        headers=other_user["headers"],
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        404,
        "Registered model not found.",
    )

    assert_no_cache(response)


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
def test_nonexistent_model_returns_404(
    client,
    owner,
    prediction_records,
    operation,
):

    response = make_prediction_request(
        client=client,
        model_url=f"{MODEL_PREFIX}/{uuid4()}",
        headers=owner["headers"],
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        404,
        "Registered model not found.",
    )


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
def test_invalid_model_uuid_returns_422(
    client,
    owner,
    prediction_records,
    operation,
):

    response = make_prediction_request(
        client=client,
        model_url=f"{MODEL_PREFIX}/invalid-uuid",
        headers=owner["headers"],
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# B. Model input schema discovery
# ============================================================


def test_get_model_input_schema(
    client,
    owner,
    model_url,
    registered_model,
    successful_run,
    prediction_record,
):

    response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        response.json()
    )

    assert schema.model_id == registered_model.id

    assert schema.version == registered_model.version

    assert schema.model_name == successful_run["best_model_name"]

    assert [
        feature.name
        for feature in schema.features
    ] == list(prediction_record)

    assert all(
        feature.feature_type == "numerical"
        for feature in schema.features
    )

    assert all(
        feature.required and feature.nullable
        for feature in schema.features
    )

    assert schema.target_column == "target"

    assert schema.class_labels == registered_model.class_labels

    assert schema.max_batch_size == 1000

    assert_no_cache(response)


def test_schema_discovery_does_not_load_artifact(
    client,
    owner,
    model_url,
    monkeypatch,
):

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Schema discovery attempted artifact loading."
        )

    monkeypatch.setattr(
        prediction_service,
        "load_model_artifact",
        forbidden_loader,
    )

    response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert response.status_code == 200


def test_schema_discovery_with_missing_artifact(
    client,
    owner,
    model_url,
    artifact_path,
):

    artifact_path.unlink()

    response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert response.status_code == 200


def test_schema_does_not_expose_storage_information(
    client,
    owner,
    model_url,
):

    response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    for field in (
        "artifact_filename",
        "artifact_checksum",
        "artifact_size_bytes",
        "storage_path",
    ):

        assert field not in body

# ============================================================
# C. Actual model predictions
# ============================================================


def test_single_prediction_matches_fitted_pipeline(
    client,
    owner,
    model_url,
    prediction_record,
    loaded_pipeline,
):

    schema_response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert schema_response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        schema_response.json()
    )

    dataframe = build_prediction_dataframe(
        [prediction_record],
        schema,
    )

    expected = loaded_pipeline.predict(
        dataframe
    ).tolist()[0]

    response = client.post(
        f"{model_url}/predict",
        headers=owner["headers"],
        json={
            "features": prediction_record,
        },
    )

    assert response.status_code == 200

    result = PredictionResponse.model_validate(
        response.json()
    )

    assert result.result.prediction == expected

    assert result.model_id == schema.model_id

    assert result.model_name == schema.model_name

    assert result.version == schema.version

    assert result.class_labels == schema.class_labels

    assert result.prediction_duration_seconds >= 0

    assert_no_cache(response)


def test_batch_prediction_matches_fitted_pipeline(
    client,
    owner,
    model_url,
    prediction_records,
    loaded_pipeline,
):

    schema_response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert schema_response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        schema_response.json()
    )

    dataframe = build_prediction_dataframe(
        prediction_records,
        schema,
    )

    expected = loaded_pipeline.predict(
        dataframe
    ).tolist()

    response = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": prediction_records,
        },
    )

    assert response.status_code == 200

    result = BatchPredictionResponse.model_validate(
        response.json()
    )

    assert result.prediction_count == len(
        prediction_records
    )

    assert [
        item.prediction
        for item in result.predictions
    ] == expected

    assert result.model_id == schema.model_id

    assert_no_cache(response)


def test_prediction_probability_equivalence(
    client,
    owner,
    model_url,
    prediction_records,
    loaded_pipeline,
):

    schema_response = client.get(
        f"{model_url}/schema",
        headers=owner["headers"],
    )

    assert schema_response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        schema_response.json()
    )

    response = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": prediction_records,
        },
    )

    assert response.status_code == 200

    result = BatchPredictionResponse.model_validate(
        response.json()
    )

    if not schema.supports_probabilities:

        assert all(
            item.probabilities is None
            for item in result.predictions
        )

        return

    dataframe = build_prediction_dataframe(
        prediction_records,
        schema,
    )

    expected = loaded_pipeline.predict_proba(
        dataframe
    )

    actual = [
        [
            probability.probability
            for probability in item.probabilities
        ]
        for item in result.predictions
    ]

    np.testing.assert_allclose(
        actual,
        expected,
        rtol=1e-7,
        atol=1e-12,
    )

    for item in result.predictions:

        assert [
            probability.label
            for probability in item.probabilities
        ] == schema.class_labels

@pytest.mark.parametrize(
    "all_null",
    [False, True],
)
def test_prediction_accepts_nullable_features(
    client,
    owner,
    model_url,
    prediction_record,
    all_null,
):

    record = prediction_record.copy()

    if all_null:

        record = {
            name: None
            for name in record
        }

    else:

        record[next(iter(record))] = None

    response = client.post(
        f"{model_url}/predict",
        headers=owner["headers"],
        json={
            "features": record,
        },
    )

    assert response.status_code == 200

    result = PredictionResponse.model_validate(
        response.json()
    )

    assert result.result.prediction in result.class_labels


def test_batch_prediction_preserves_input_order(
    client,
    owner,
    model_url,
    prediction_records,
):

    forward = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": prediction_records,
        },
    )

    reverse = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": list(
                reversed(prediction_records)
            ),
        },
    )

    assert forward.status_code == 200
    assert reverse.status_code == 200

    forward_predictions = [
        item["prediction"]
        for item in forward.json()["predictions"]
    ]

    reverse_predictions = [
        item["prediction"]
        for item in reverse.json()["predictions"]
    ]

    assert reverse_predictions == list(
        reversed(forward_predictions)
    )


@pytest.mark.parametrize(
    "batch_size",
    [1, 1000],
)
def test_valid_batch_size_boundaries(
    client,
    owner,
    model_url,
    prediction_record,
    batch_size,
):

    response = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": [
                prediction_record
            ] * batch_size,
        },
    )

    assert response.status_code == 200

    result = BatchPredictionResponse.model_validate(
        response.json()
    )

    assert result.prediction_count == batch_size

    assert len(result.predictions) == batch_size

    assert_no_cache(response)

# ============================================================
# D. Request structure validation
# ============================================================


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"features": None},
        {"features": []},
        {"features": {}},
        {"features": "invalid"},
        {"features": {"age": [1, 2]}},
        {"features": {"age": {"value": 1}}},
        {"features": {"": 1}},
        {"features": {"   ": 1}},
        {"features": {"age": "x" * 10001}},
        {
            "features": {"age": 25},
            "unexpected": True,
        },
    ],
)
def test_invalid_single_request_returns_422(
    client,
    owner,
    payload,
):

    response = client.post(
        f"{MODEL_PREFIX}/{uuid4()}/predict",
        headers=owner["headers"],
        json=payload,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"records": None},
        {"records": []},
        {"records": {}},
        {"records": "invalid"},
        {"records": [None]},
        {"records": [{}]},
        {"records": [{"age": [1, 2]}]},
        {"records": [{"age": 25}] * 1001},
        {
            "records": [{"age": 25}],
            "unexpected": True,
        },
    ],
)
def test_invalid_batch_request_returns_422(
    client,
    owner,
    payload,
):

    response = client.post(
        f"{MODEL_PREFIX}/{uuid4()}/predict/batch",
        headers=owner["headers"],
        json=payload,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# E. Model-specific input validation
# ============================================================


@pytest.mark.parametrize(
    "invalidity",
    [
        "missing_feature",
        "unexpected_feature",
        "wrong_type",
        "boolean_as_number",
    ],
)
@pytest.mark.parametrize(
    "operation",
    ["single", "batch"],
)
def test_invalid_model_features_return_400(
    client,
    owner,
    model_url,
    prediction_record,
    monkeypatch,
    invalidity,
    operation,
):

    record = prediction_record.copy()

    feature = next(iter(record))

    if invalidity == "missing_feature":

        del record[feature]

    elif invalidity == "unexpected_feature":

        record["target"] = 0

    elif invalidity == "wrong_type":

        record[feature] = "invalid"

    else:

        record[feature] = True

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Invalid features reached artifact loading."
        )

    monkeypatch.setattr(
        prediction_service,
        "load_model_artifact",
        forbidden_loader,
    )

    response = make_prediction_request(
        client=client,
        model_url=model_url,
        headers=owner["headers"],
        operation=operation,
        records=[record],
    )

    assert_error_response(
        response,
        400,
        "Prediction input does not match "
        "the model input schema.",
    )

    assert_no_cache(response)


def test_invalid_record_rejects_entire_batch(
    client,
    owner,
    model_url,
    prediction_records,
    monkeypatch,
):

    records = [
        record.copy()
        for record in prediction_records
    ]

    records[-1]["unexpected_feature"] = 1

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Invalid batch reached artifact loading."
        )

    monkeypatch.setattr(
        prediction_service,
        "load_model_artifact",
        forbidden_loader,
    )

    response = client.post(
        f"{model_url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": records,
        },
    )

    assert_error_response(
        response,
        400,
        "Prediction input does not match "
        "the model input schema.",
    )

# ============================================================
# F. Artifact availability and integrity
# ============================================================


@pytest.mark.parametrize(
    "damage",
    ["missing", "incorrect_size", "incorrect_checksum"],
)
@pytest.mark.parametrize(
    "operation",
    ["single", "batch"],
)
def test_unavailable_artifact_returns_503(
    client,
    owner,
    model_url,
    artifact_path,
    prediction_records,
    damage,
    operation,
):

    if damage == "missing":

        artifact_path.unlink()

    elif damage == "incorrect_size":

        with artifact_path.open("ab") as file:

            file.write(b"corrupted")

    else:

        content = bytearray(
            artifact_path.read_bytes()
        )

        content[len(content) // 2] ^= 1

        artifact_path.write_bytes(content)

    response = make_prediction_request(
        client=client,
        model_url=model_url,
        headers=owner["headers"],
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        503,
        "Registered model artifact is unavailable.",
    )

    assert str(artifact_path) not in response.text

    assert_no_cache(response)

# ============================================================
# G. Sanitized service failures
# ============================================================


@pytest.mark.parametrize(
    "operation,function_name",
    [
        ("schema", "get_model_input_schema"),
        ("single", "predict_registered_model"),
        ("batch", "predict_registered_model_batch"),
    ],
)
@pytest.mark.parametrize(
    "exception_type,expected_status,expected_detail",
    [
        (
            prediction_service.InvalidPredictionMetadataError,
            500,
            "Prediction operation could not be completed.",
        ),
        (
            prediction_service.RegisteredModelInferenceError,
            500,
            "Prediction operation could not be completed.",
        ),
        (
            prediction_service.PredictionServiceError,
            500,
            "Prediction operation could not be completed.",
        ),
        (
            SQLAlchemyError,
            503,
            "Prediction database operation is unavailable.",
        ),
    ],
)
def test_service_errors_are_sanitized(
    client,
    owner,
    prediction_records,
    monkeypatch,
    operation,
    function_name,
    exception_type,
    expected_status,
    expected_detail,
):

    def failing_service(**kwargs):

        raise exception_type(
            "Sensitive internal implementation details."
        )

    monkeypatch.setattr(
        prediction_service,
        function_name,
        failing_service,
    )

    response = make_prediction_request(
        client=client,
        model_url=f"{MODEL_PREFIX}/{uuid4()}",
        headers=owner["headers"],
        operation=operation,
        records=prediction_records,
    )

    assert_error_response(
        response,
        expected_status,
        expected_detail,
    )

    assert "Sensitive internal" not in response.text

    assert_no_cache(response)

# ============================================================
# H. Algorithm-specific serving behaviour
# ============================================================


@pytest.mark.parametrize(
    "model_name,supports_probabilities",
    [
        ("logistic_regression", True),
        ("svm", False),
    ],
)
def test_algorithm_specific_probability_support(
    client,
    owner,
    uploaded_dataset,
    prediction_records,
    model_name,
    supports_probabilities,
):

    configuration = make_configuration(
        selected_models=[model_name],
    )

    experiment_response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
        configuration=configuration,
    )

    assert experiment_response.status_code == 201

    experiment_id = experiment_response.json()["id"]

    training_response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment_id,
    )

    assert training_response.status_code == 201

    training_run = training_response.json()

    assert training_run["status"] == "succeeded"

    assert training_run["best_model_name"] == model_name

    registry_response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params={
            "experiment_id": experiment_id,
        },
    )

    assert registry_response.status_code == 200

    models = registry_response.json()["models"]

    assert len(models) == 1

    model_id = models[0]["id"]

    url = f"{MODEL_PREFIX}/{model_id}"

    schema_response = client.get(
        f"{url}/schema",
        headers=owner["headers"],
    )

    assert schema_response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        schema_response.json()
    )

    assert schema.model_name == model_name

    assert (
        schema.supports_probabilities
        is supports_probabilities
    )

    single_response = client.post(
        f"{url}/predict",
        headers=owner["headers"],
        json={
            "features": prediction_records[0],
        },
    )

    assert single_response.status_code == 200

    single = PredictionResponse.model_validate(
        single_response.json()
    )

    batch_response = client.post(
        f"{url}/predict/batch",
        headers=owner["headers"],
        json={
            "records": prediction_records,
        },
    )

    assert batch_response.status_code == 200

    batch = BatchPredictionResponse.model_validate(
        batch_response.json()
    )

    assert (
        single.result.prediction
        == batch.predictions[0].prediction
    )

    results = [
        single.result,
        *batch.predictions,
    ]

    for result in results:

        if supports_probabilities:

            assert result.probabilities is not None

            assert [
                probability.label
                for probability in result.probabilities
            ] == schema.class_labels

            assert sum(
                probability.probability
                for probability in result.probabilities
            ) == pytest.approx(
                1.0,
                abs=1e-6,
            )

        else:

            assert result.probabilities is None


# ============================================================
# Optimized model HTTP lifecycle
# ============================================================


def test_optimized_model_http_lifecycle(
    client,
    owner,
    other_user,
    uploaded_dataset,
    db_session,
    prediction_records,
):
    import hashlib

    from io import BytesIO
    from uuid import UUID

    import joblib

    from sqlalchemy import select
    from sklearn.linear_model import LogisticRegression
    from sklearn.utils.validation import check_is_fitted

    from app.models import RegisteredModel

    from app.schemas.training_run import TrainingRunResponse

    from app.schemas.registered_model import (
        RegisteredModelResponse,
    )

    headers = owner["headers"]

    configuration = make_configuration(
        selected_models=["logistic_regression"],
    )

    configuration["training"]["optimization"] = {
        "enabled": True,
        "n_trials": 6,
        "timeout_seconds": 60,
    }

    # --------------------------------------------------------
    # Create the optimized experiment through HTTP.
    # --------------------------------------------------------

    creation = create_experiment_request(
        client=client,
        headers=headers,
        dataset_id=uploaded_dataset["id"],
        configuration=configuration,
        name="Optimized HTTP Lifecycle",
    )

    assert creation.status_code == 201

    experiment = creation.json()

    experiment_id = experiment["id"]

    original_configuration = experiment["configuration"]

    assert original_configuration["training"][
        "optimization"
    ] == configuration["training"]["optimization"]

    # --------------------------------------------------------
    # Execute real optimization and final training.
    # --------------------------------------------------------

    training = execute_training_request(
        client=client,
        headers=headers,
        experiment_id=experiment_id,
    )

    assert training.status_code == 201

    assert_no_cache(training)

    body = training.json()

    # Computed fields belong to the serialized HTTP
    # representation, not the schema's validation input.

    from copy import deepcopy

    validation_payload = deepcopy(body)

    selection_payload = validation_payload[
        "selection_result"
    ]

    for field in (
        "successful_count",
        "failed_count",
        "skipped_count",
    ):
        selection_payload.pop(field)

    for history_payload in selection_payload[
        "optimization_results"
    ]:
        for field in (
            "completed_trials",
            "failed_trials",
            "skipped_trials",
        ):
            history_payload.pop(field)

    run = TrainingRunResponse.model_validate(
        validation_payload
    )

    # Recompute all derived fields and verify the complete
    # HTTP response, including its serialized counts.

    assert run.model_dump(mode="json") == body

    assert run.status == "succeeded"

    assert body["configuration_snapshot"] == (
        original_configuration
    )

    assert len(
        run.selection_result.optimization_results
    ) == 1

    history = run.selection_result.optimization_results[0]

    assert history.model_name == "logistic_regression"

    assert history.requested_trials == 6
    assert history.completed_trials == 6
    assert history.failed_trials == 0
    assert history.skipped_trials == 0

    # Exercise a genuinely optimized winner in this
    # seeded regression scenario.

    assert history.best_trial_number is not None

    assert (
        history.best_candidate.mean_score
        > history.baseline.mean_score
    )

    assert (
        history.best_candidate.hyperparameters
        != history.baseline.hyperparameters
    )

    winning_parameters = (
        history.best_candidate.hyperparameters
    )

    assert (
        run.training_metadata.best_model_hyperparameters
        == winning_parameters
    )

    assert (
        run.best_cv_score
        == history.best_candidate.mean_score
    )

    assert "optuna" in run.environment_metadata

    # --------------------------------------------------------
    # Retrieve the persisted training run.
    # --------------------------------------------------------

    run_url = (
        f"/api/v1/experiments/{experiment_id}"
        f"/runs/{run.id}"
    )

    retrieved = client.get(
        run_url,
        headers=headers,
    )

    assert retrieved.status_code == 200

    assert retrieved.json() == body

    assert_no_cache(retrieved)

    # --------------------------------------------------------
    # Retrieve the automatically registered model.
    # --------------------------------------------------------

    db_session.expire_all()

    registered = db_session.scalars(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id == run.id
        )
    ).one()

    url = f"{MODEL_PREFIX}/{registered.id}"

    details = client.get(
        url,
        headers=headers,
    )

    assert details.status_code == 200

    assert_no_cache(details)

    model = RegisteredModelResponse.model_validate(
        details.json()
    )

    assert model.training_run_id == run.id

    assert model.experiment_id == UUID(experiment_id)

    assert model.version == 1

    assert model.model_name == run.best_model_name

    assert model.best_cv_score == run.best_cv_score

    for field in (
        "configuration_snapshot",
        "dataset_checksum",
        "environment_metadata",
        "evaluation_result",
        "training_metadata",
    ):
        assert details.json()[field] == body[field]

    # --------------------------------------------------------
    # Download and verify the actual fitted artifact.
    # --------------------------------------------------------

    download = client.get(
        f"{url}/download",
        headers=headers,
    )

    assert download.status_code == 200

    assert len(download.content) == (
        model.artifact_size_bytes
    )

    assert hashlib.sha256(
        download.content
    ).hexdigest() == model.artifact_checksum

    pipeline = joblib.load(
        BytesIO(download.content)
    )

    assert list(pipeline.named_steps) == [
        "preprocessor",
        "model",
    ]

    estimator = pipeline.named_steps["model"]

    assert isinstance(
        estimator,
        LogisticRegression,
    )

    check_is_fitted(
        pipeline.named_steps["preprocessor"]
    )

    check_is_fitted(estimator)

    actual_parameters = estimator.get_params(
        deep=False
    )

    for name, value in winning_parameters.items():
        assert actual_parameters[name] == value

    assert actual_parameters["random_state"] == (
        original_configuration["training"]["random_state"]
    )

    # --------------------------------------------------------
    # Discover the optimized model's input schema.
    # --------------------------------------------------------

    schema_response = client.get(
        f"{url}/schema",
        headers=headers,
    )

    assert schema_response.status_code == 200

    schema = ModelInputSchemaResponse.model_validate(
        schema_response.json()
    )

    assert schema.model_id == model.id

    assert schema.supports_probabilities is True

    assert schema.class_labels == model.class_labels

    assert_no_cache(schema_response)

    # Calculate expected predictions using the
    # downloaded artifact independently of HTTP inference.

    dataframe = build_prediction_dataframe(
        prediction_records,
        schema,
    )

    expected_predictions = pipeline.predict(
        dataframe
    ).tolist()

    expected_probabilities = pipeline.predict_proba(
        dataframe
    )

    np.testing.assert_array_equal(
        pipeline.classes_,
        schema.class_labels,
    )

    # --------------------------------------------------------
    # Verify single-record inference.
    # --------------------------------------------------------

    single_response = client.post(
        f"{url}/predict",
        headers=headers,
        json={
            "features": prediction_records[0],
        },
    )

    assert single_response.status_code == 200

    single = PredictionResponse.model_validate(
        single_response.json()
    )

    assert single.model_id == model.id

    assert single.result.prediction == (
        expected_predictions[0]
    )

    assert single.result.probabilities is not None

    assert [
        probability.label
        for probability in single.result.probabilities
    ] == schema.class_labels

    np.testing.assert_allclose(
        [
            probability.probability
            for probability in single.result.probabilities
        ],
        expected_probabilities[0],
        rtol=1e-12,
        atol=1e-12,
    )

    assert_no_cache(single_response)

    # --------------------------------------------------------
    # Verify batch inference and probability equivalence.
    # --------------------------------------------------------

    batch_response = client.post(
        f"{url}/predict/batch",
        headers=headers,
        json={
            "records": prediction_records,
        },
    )

    assert batch_response.status_code == 200

    batch = BatchPredictionResponse.model_validate(
        batch_response.json()
    )

    assert batch.model_id == model.id

    assert batch.prediction_count == len(
        prediction_records
    )

    assert [
        item.prediction
        for item in batch.predictions
    ] == expected_predictions

    for item in batch.predictions:

        assert item.probabilities is not None

        assert [
            probability.label
            for probability in item.probabilities
        ] == schema.class_labels

    actual_probabilities = [
        [
            probability.probability
            for probability in item.probabilities
        ]
        for item in batch.predictions
    ]

    np.testing.assert_allclose(
        actual_probabilities,
        expected_probabilities,
        rtol=1e-12,
        atol=1e-12,
    )

    assert_no_cache(batch_response)

    # --------------------------------------------------------
    # Preserve ownership protections for optimized models.
    # --------------------------------------------------------

    foreign_headers = other_user["headers"]

    for protected_url in (
        run_url,
        url,
        f"{url}/download",
        f"{url}/schema",
    ):
        denied = client.get(
            protected_url,
            headers=foreign_headers,
        )

        assert denied.status_code == 404

    denied_prediction = client.post(
        f"{url}/predict",
        headers=foreign_headers,
        json={
            "features": prediction_records[0],
        },
    )

    assert denied_prediction.status_code == 404
