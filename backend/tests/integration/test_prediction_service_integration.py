
"""Integration tests for registered model serving."""

from uuid import uuid4

import numpy as np
import pytest

from app.models import RegisteredModel, TrainingRun

from app.services import prediction as service

from app.services.registered_model import (
    RegisteredModelNotFoundError,
)

from app.ml_engine.predictor import (
    InvalidPredictionInputError,
    build_prediction_dataframe,
)

from app.schemas.prediction import (
    ModelInputSchemaResponse,
    PredictionResponse,
    BatchPredictionResponse,
)

from test_registered_model_service import (
    make_config,
    make_user,
    owner,
    other_user,
    settings,
    iris_dataframe,
    make_dataset,
    dataset,
    make_experiment,
    experiment,
    running_context,
    training_result,
    successful_run,
    registered_model,
    artifact_path,
    loaded_pipeline,
)


pytestmark = pytest.mark.integration


# ============================================================
# Prediction fixtures
# ============================================================


@pytest.fixture
def prediction_records(iris_dataframe):

    return (
        iris_dataframe
        .drop(columns=["target"])
        .iloc[[0, 50, 100]]
        .to_dict(orient="records")
    )


@pytest.fixture
def prediction_record(prediction_records):

    return prediction_records[0]


@pytest.fixture
def serving_ids(
    db_session,
    owner,
    registered_model,
):

    user_id = owner.id
    model_id = registered_model.id

    db_session.commit()

    return user_id, model_id

# ============================================================
# A. Model schema discovery
# ============================================================


def test_discover_registered_model_schema(
    db_session,
    serving_ids,
    registered_model,
    successful_run,
    iris_dataframe,
):
    user_id, model_id = serving_ids

    response = service.get_model_input_schema(
        db=db_session,
        user_id=user_id,
        model_id=model_id,
    )

    expected_features = tuple(
        iris_dataframe.drop(
            columns=["target"]
        ).columns
    )

    assert isinstance(
        response,
        ModelInputSchemaResponse,
    )

    assert response.model_id == model_id

    assert response.version == registered_model.version

    assert (
        response.model_name
        == successful_run.best_model_name
    )

    assert (
        response.feature_schema.feature_columns
        == expected_features
    )

    assert [
        feature.name
        for feature in response.features
    ] == list(expected_features)

    assert all(
        feature.feature_type == "numerical"
        for feature in response.features
    )

    assert all(
        feature.required and feature.nullable
        for feature in response.features
    )

    assert response.target_column == "target"

    assert (
        response.class_labels
        == registered_model.class_labels
    )

    assert response.max_batch_size == 1000


def test_schema_discovery_without_artifact(
    db_session,
    serving_ids,
    artifact_path,
):
    user_id, model_id = serving_ids

    artifact_path.unlink()

    response = service.get_model_input_schema(
        db_session,
        user_id,
        model_id,
    )

    assert response.model_id == model_id


def test_schema_does_not_expose_storage_metadata(
    db_session,
    serving_ids,
):
    user_id, model_id = serving_ids

    response = service.get_model_input_schema(
        db_session,
        user_id,
        model_id,
    )

    payload = response.model_dump()

    for field in (
        "artifact_filename",
        "artifact_checksum",
        "artifact_size_bytes",
        "storage_path",
    ):

        assert field not in payload


# ============================================================
# B. Ownership enforcement
# ============================================================


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
def test_foreign_model_access_is_rejected(
    db_session,
    serving_ids,
    other_user,
    prediction_records,
    settings,
    monkeypatch,
    operation,
):
    _, model_id = serving_ids

    foreign_user_id = other_user.id

    db_session.commit()

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Unauthorized access reached artifact loading."
        )

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        forbidden_loader,
    )

    with pytest.raises(RegisteredModelNotFoundError):

        if operation == "schema":

            service.get_model_input_schema(
                db_session,
                foreign_user_id,
                model_id,
            )

        elif operation == "single":

            service.predict_registered_model(
                db_session,
                foreign_user_id,
                model_id,
                prediction_records[0],
                settings,
            )

        else:

            service.predict_registered_model_batch(
                db_session,
                foreign_user_id,
                model_id,
                prediction_records,
                settings,
            )


@pytest.mark.parametrize(
    "operation",
    ["schema", "single", "batch"],
)
def test_nonexistent_model_is_rejected(
    db_session,
    owner,
    prediction_records,
    settings,
    operation,
):
    user_id = owner.id
    unknown_model_id = uuid4()

    with pytest.raises(RegisteredModelNotFoundError):

        if operation == "schema":

            service.get_model_input_schema(
                db_session,
                user_id,
                unknown_model_id,
            )

        elif operation == "single":

            service.predict_registered_model(
                db_session,
                user_id,
                unknown_model_id,
                prediction_records[0],
                settings,
            )

        else:

            service.predict_registered_model_batch(
                db_session,
                user_id,
                unknown_model_id,
                prediction_records,
                settings,
            )

# ============================================================
# C. Actual registered model inference
# ============================================================


def test_registered_model_single_prediction(
    db_session,
    serving_ids,
    prediction_record,
    loaded_pipeline,
    settings,
):
    user_id, model_id = serving_ids

    schema = service.get_model_input_schema(
        db_session,
        user_id,
        model_id,
    )

    dataframe = build_prediction_dataframe(
        [prediction_record],
        schema,
    )

    expected = loaded_pipeline.predict(
        dataframe
    ).tolist()[0]

    response = service.predict_registered_model(
        db=db_session,
        user_id=user_id,
        model_id=model_id,
        record=prediction_record,
        settings=settings,
    )

    assert isinstance(response, PredictionResponse)

    assert response.model_id == model_id

    assert response.result.prediction == expected

    assert response.class_labels == schema.class_labels

    assert response.version == schema.version

    assert response.prediction_duration_seconds >= 0

    assert not db_session.in_transaction()


def test_registered_model_batch_prediction(
    db_session,
    serving_ids,
    prediction_records,
    loaded_pipeline,
    settings,
):
    user_id, model_id = serving_ids

    schema = service.get_model_input_schema(
        db_session,
        user_id,
        model_id,
    )

    dataframe = build_prediction_dataframe(
        prediction_records,
        schema,
    )

    expected = loaded_pipeline.predict(
        dataframe
    ).tolist()

    response = service.predict_registered_model_batch(
        db=db_session,
        user_id=user_id,
        model_id=model_id,
        records=prediction_records,
        settings=settings,
    )

    assert isinstance(
        response,
        BatchPredictionResponse,
    )

    assert response.prediction_count == len(
        prediction_records
    )

    assert [
        item.prediction
        for item in response.predictions
    ] == expected

    assert response.model_id == model_id

    assert not db_session.in_transaction()


def test_registered_model_probability_equivalence(
    db_session,
    serving_ids,
    prediction_records,
    loaded_pipeline,
    settings,
):
    user_id, model_id = serving_ids

    schema = service.get_model_input_schema(
        db_session,
        user_id,
        model_id,
    )

    response = service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        prediction_records,
        settings,
    )

    if not schema.supports_probabilities:

        assert all(
            item.probabilities is None
            for item in response.predictions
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
        for item in response.predictions
    ]

    np.testing.assert_allclose(
        actual,
        expected,
        rtol=1e-7,
        atol=1e-12,
    )

    for item in response.predictions:

        assert [
            probability.label
            for probability in item.probabilities
        ] == schema.class_labels


def test_single_and_batch_predictions_are_consistent(
    db_session,
    serving_ids,
    prediction_records,
    settings,
):
    user_id, model_id = serving_ids

    batch = service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        prediction_records,
        settings,
    )

    for index, record in enumerate(prediction_records):

        single = service.predict_registered_model(
            db_session,
            user_id,
            model_id,
            record,
            settings,
        )

        expected = batch.predictions[index]

        assert (
            single.result.prediction
            == expected.prediction
        )

        if expected.probabilities is None:

            assert single.result.probabilities is None

        else:

            np.testing.assert_allclose(
                [
                    item.probability
                    for item in single.result.probabilities
                ],
                [
                    item.probability
                    for item in expected.probabilities
                ],
                rtol=1e-7,
                atol=1e-12,
            )

def test_registered_model_handles_missing_values(
    db_session,
    serving_ids,
    prediction_record,
    settings,
):
    user_id, model_id = serving_ids

    record = prediction_record.copy()

    first_feature = next(iter(record))

    record[first_feature] = None

    response = service.predict_registered_model(
        db_session,
        user_id,
        model_id,
        record,
        settings,
    )

    assert (
        response.result.prediction
        in response.class_labels
    )


def test_registered_model_handles_all_null_features(
    db_session,
    serving_ids,
    prediction_record,
    settings,
):
    user_id, model_id = serving_ids

    record = {
        name: None
        for name in prediction_record
    }

    response = service.predict_registered_model(
        db_session,
        user_id,
        model_id,
        record,
        settings,
    )

    assert (
        response.result.prediction
        in response.class_labels
    )


def test_batch_preserves_input_order(
    db_session,
    serving_ids,
    prediction_records,
    settings,
):
    user_id, model_id = serving_ids

    forward = service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        prediction_records,
        settings,
    )

    reverse = service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        list(reversed(prediction_records)),
        settings,
    )

    assert [
        item.prediction
        for item in reverse.predictions
    ] == list(
        reversed([
            item.prediction
            for item in forward.predictions
        ])
    )

# ============================================================
# D. Artifact integrity and input validation
# ============================================================


@pytest.mark.parametrize(
    "damage",
    [
        "missing",
        "incorrect_size",
        "incorrect_checksum",
    ],
)
def test_unavailable_artifact_rejects_prediction(
    db_session,
    serving_ids,
    artifact_path,
    prediction_record,
    settings,
    damage,
):
    user_id, model_id = serving_ids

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

    with pytest.raises(
        service.PredictionArtifactUnavailableError
    ) as error:

        service.predict_registered_model(
            db_session,
            user_id,
            model_id,
            prediction_record,
            settings,
        )

    assert str(artifact_path) not in str(error.value)

    assert not db_session.in_transaction()


@pytest.mark.parametrize(
    "invalidity",
    [
        "missing_feature",
        "unexpected_feature",
        "wrong_type",
        "boolean_as_number",
        "nonfinite_number",
    ],
)
def test_invalid_input_is_rejected_before_artifact_loading(
    db_session,
    serving_ids,
    prediction_record,
    settings,
    monkeypatch,
    invalidity,
):
    user_id, model_id = serving_ids

    record = prediction_record.copy()

    feature = next(iter(record))

    if invalidity == "missing_feature":

        del record[feature]

    elif invalidity == "unexpected_feature":

        record["target"] = 0

    elif invalidity == "wrong_type":

        record[feature] = "invalid"

    elif invalidity == "boolean_as_number":

        record[feature] = True

    else:

        record[feature] = float("inf")

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Invalid input reached artifact loading."
        )

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        forbidden_loader,
    )

    with pytest.raises(InvalidPredictionInputError):

        service.predict_registered_model(
            db_session,
            user_id,
            model_id,
            record,
            settings,
        )

    assert not db_session.in_transaction()


def test_invalid_batch_rejects_entire_request(
    db_session,
    serving_ids,
    prediction_records,
    settings,
    monkeypatch,
):
    user_id, model_id = serving_ids

    invalid_record = prediction_records[0].copy()

    invalid_record["unexpected"] = 1

    records = [
        prediction_records[0],
        invalid_record,
    ]

    def forbidden_loader(**kwargs):

        pytest.fail(
            "Invalid batch reached artifact loading."
        )

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        forbidden_loader,
    )

    with pytest.raises(InvalidPredictionInputError):

        service.predict_registered_model_batch(
            db_session,
            user_id,
            model_id,
            records,
            settings,
        )


# ============================================================
# E. Transaction lifecycle and read-only inference
# ============================================================


def test_transaction_ends_before_artifact_loading(
    db_session,
    serving_ids,
    prediction_record,
    settings,
    monkeypatch,
):
    user_id, model_id = serving_ids

    original_loader = service.load_model_artifact

    loader_called = False

    def checked_loader(**kwargs):

        nonlocal loader_called

        assert not db_session.in_transaction()

        loader_called = True

        return original_loader(**kwargs)

    monkeypatch.setattr(
        service,
        "load_model_artifact",
        checked_loader,
    )

    response = service.predict_registered_model(
        db_session,
        user_id,
        model_id,
        prediction_record,
        settings,
    )

    assert loader_called

    assert response.model_id == model_id

    assert not db_session.in_transaction()


def test_transaction_ends_before_inference(
    db_session,
    serving_ids,
    prediction_records,
    settings,
    monkeypatch,
):
    user_id, model_id = serving_ids

    original_predictor = (
        service.predict_classification_batch
    )

    predictor_called = False

    def checked_predictor(**kwargs):

        nonlocal predictor_called

        assert not db_session.in_transaction()

        predictor_called = True

        return original_predictor(**kwargs)

    monkeypatch.setattr(
        service,
        "predict_classification_batch",
        checked_predictor,
    )

    response = service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        prediction_records,
        settings,
    )

    assert predictor_called

    assert response.prediction_count == len(
        prediction_records
    )

    assert not db_session.in_transaction()


def test_prediction_preserves_model_and_training_run(
    db_session,
    serving_ids,
    registered_model,
    artifact_path,
    prediction_records,
    settings,
):
    user_id, model_id = serving_ids

    run_id = registered_model.training_run_id

    run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert run is not None

    original_version = registered_model.version

    original_checksum = (
        registered_model.artifact_checksum
    )

    original_size = (
        registered_model.artifact_size_bytes
    )

    original_status = run.status

    original_score = run.best_cv_score

    original_artifact = artifact_path.read_bytes()

    service.predict_registered_model_batch(
        db_session,
        user_id,
        model_id,
        prediction_records,
        settings,
    )

    db_session.expire_all()

    stored_model = db_session.get(
        RegisteredModel,
        model_id,
    )

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_model is not None

    assert stored_run is not None

    assert stored_model.version == original_version

    assert (
        stored_model.artifact_checksum
        == original_checksum
    )

    assert (
        stored_model.artifact_size_bytes
        == original_size
    )

    assert stored_run.status == original_status

    assert stored_run.best_cv_score == original_score

    assert (
        artifact_path.read_bytes()
        == original_artifact
    )


def test_prediction_rejects_pending_database_writes(
    db_session,
    serving_ids,
    registered_model,
    prediction_record,
    settings,
):
    user_id, model_id = serving_ids

    original_version = registered_model.version

    registered_model.version = original_version + 1

    try:

        with pytest.raises(
            service.PredictionServiceError
        ):

            service.predict_registered_model(
                db_session,
                user_id,
                model_id,
                prediction_record,
                settings,
            )

        assert registered_model in db_session.dirty

    finally:

        db_session.rollback()
