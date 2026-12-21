
import hashlib

from io import BytesIO
from uuid import UUID, uuid4

import joblib
import numpy as np
import pytest

import asyncio

from contextlib import ExitStack, contextmanager

from app.routers.registered_models import (
    ModelArtifactStreamingResponse,
)

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sklearn.datasets import load_iris

from app.models import (
    Experiment,
    TrainingRun,
    RegisteredModel,
)

from app.schemas.registered_model import (
    RegisteredModelResponse,
    RegisteredModelListResponse,
)

from app.services import registered_model as registry_service

from app.services.registered_model import (
    ModelRegistryPersistenceError,
)

from app.utils.model_storage import (
    load_model_artifact,
)

from test_experiment_api import (
    dataset_settings,
    client,
    owner,
    other_user,
    uploaded_dataset,
    foreign_dataset,
    experiment,
    foreign_experiment,
    successful_run,
    make_configuration,
    create_experiment_request,
    execute_training_request,
    assert_no_cache,
    assert_error_response,
)
from starlette.requests import ClientDisconnect

pytestmark = pytest.mark.integration


MODEL_PREFIX = "/api/v1/models"

EXPERIMENT_PREFIX = "/api/v1/experiments"


# ============================================================
# Registered model fixtures
# ============================================================


@pytest.fixture
def registered_model(db_session, successful_run):
    model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == UUID(successful_run["id"])
        )
    )

    assert model is not None

    return model


@pytest.fixture
def artifact_path(
    registered_model,
    dataset_settings,
):
    return (
        dataset_settings.model_storage_path
        / registered_model.artifact_filename
    )


@pytest.fixture
def model_url(registered_model):
    return f"{MODEL_PREFIX}/{registered_model.id}"


@pytest.fixture
def download_url(model_url):
    return f"{model_url}/download"

# ============================================================
# Group A: Authentication and authorization
# ============================================================


@pytest.mark.parametrize(
    "method,path",
    [
        ("GET", ""),
        ("GET", "/{model_id}"),
        ("GET", "/{model_id}/download"),
        ("DELETE", "/{model_id}"),
    ],
)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
    ],
)
def test_model_endpoints_require_authentication(
    client,
    method,
    path,
    headers,
):
    url = MODEL_PREFIX + path.format(
        model_id=uuid4()
    )

    response = client.request(
        method,
        url,
        headers=headers,
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )

    assert (
        response.headers["www-authenticate"]
        == "Bearer"
    )


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/download"),
        ("DELETE", ""),
    ],
)
def test_foreign_model_access_rejected(
    client,
    db_session,
    other_user,
    registered_model,
    artifact_path,
    model_url,
    method,
    suffix,
):
    model_id = registered_model.id

    response = client.request(
        method,
        model_url + suffix,
        headers=other_user["headers"],
    )

    assert_error_response(
        response,
        404,
        "Registered model not found.",
    )

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is not None

    assert artifact_path.is_file()


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/download"),
        ("DELETE", ""),
    ],
)
def test_nonexistent_model_returns_404(
    client,
    owner,
    method,
    suffix,
):
    response = client.request(
        method,
        f"{MODEL_PREFIX}/{uuid4()}{suffix}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Registered model not found.",
    )


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/download"),
        ("DELETE", ""),
    ],
)
def test_invalid_model_uuid_returns_422(
    client,
    owner,
    method,
    suffix,
):
    response = client.request(
        method,
        f"{MODEL_PREFIX}/invalid-uuid{suffix}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# Group B: Model listing
# ============================================================


def test_empty_model_registry(client, owner):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.json() == {
        "models": [],
        "total": 0,
        "limit": 20,
        "offset": 0,
    }

    assert_no_cache(response)


def test_list_owned_registered_models(
    client,
    owner,
    registered_model,
    successful_run,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert_no_cache(response)

    body = RegisteredModelListResponse.model_validate(
        response.json()
    )

    assert body.total == 1

    assert len(body.models) == 1

    model = body.models[0]

    assert model.id == registered_model.id

    assert model.version == 1

    assert model.model_name == (
        successful_run["best_model_name"]
    )

    assert model.best_cv_score == (
        successful_run["best_cv_score"]
    )


def test_model_list_excludes_foreign_models(
    client,
    other_user,
    registered_model,
):
    response = client.get(
        MODEL_PREFIX,
        headers=other_user["headers"],
    )

    assert response.status_code == 200

    assert response.json()["models"] == []

    assert response.json()["total"] == 0


def test_filter_models_by_owned_experiment(
    client,
    owner,
    experiment,
    registered_model,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params={
            "experiment_id": experiment["id"],
        },
    )

    assert response.status_code == 200

    body = response.json()

    assert body["total"] == 1

    assert body["models"][0]["id"] == str(
        registered_model.id
    )


def test_filter_models_by_foreign_experiment_rejected(
    client,
    owner,
    foreign_experiment,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params={
            "experiment_id": foreign_experiment["id"],
        },
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


def test_filter_models_by_missing_experiment(
    client,
    owner,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params={
            "experiment_id": str(uuid4()),
        },
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


@pytest.mark.parametrize(
    "limit,offset,expected_count",
    [
        (1, 0, 1),
        (20, 0, 1),
        (100, 0, 1),
        (1, 1, 0),
        (20, 100, 0),
    ],
)
def test_model_list_pagination(
    client,
    owner,
    registered_model,
    limit,
    offset,
    expected_count,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params={
            "limit": limit,
            "offset": offset,
        },
    )

    assert response.status_code == 200

    body = response.json()

    assert body["total"] == 1

    assert body["limit"] == limit

    assert body["offset"] == offset

    assert len(body["models"]) == expected_count


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": -1},
        {"limit": 101},
        {"limit": "invalid"},
        {"offset": -1},
        {"offset": 2_147_483_648},
        {"offset": "invalid"},
        {"experiment_id": "invalid-uuid"},
    ],
)
def test_invalid_model_list_parameters(
    client,
    owner,
    params,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
        params=params,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# Group C: Registered model details
# ============================================================


def test_retrieve_registered_model_details(
    client,
    owner,
    registered_model,
    successful_run,
    model_url,
):
    response = client.get(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert_no_cache(response)

    body = RegisteredModelResponse.model_validate(
        response.json()
    )

    assert body.id == registered_model.id

    assert body.training_run_id == UUID(
        successful_run["id"]
    )

    assert body.experiment_id == UUID(
        successful_run["experiment_id"]
    )

    assert body.version == 1

    assert body.serialization_format == "joblib"

    assert body.artifact_checksum == (
        registered_model.artifact_checksum
    )

    assert body.artifact_size_bytes == (
        registered_model.artifact_size_bytes
    )

    assert body.model_name == (
        successful_run["best_model_name"]
    )

    assert body.best_cv_score == (
        successful_run["best_cv_score"]
    )


def test_model_details_match_training_results(
    client,
    owner,
    successful_run,
    model_url,
):
    response = client.get(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    for field in (
        "configuration_snapshot",
        "dataset_checksum",
        "environment_metadata",
        "evaluation_result",
        "training_metadata",
    ):
        assert body[field] == successful_run[field]


def test_model_details_hide_internal_storage_fields(
    client,
    owner,
    registered_model,
    artifact_path,
    model_url,
):
    response = client.get(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    forbidden_fields = {
        "artifact_filename",
        "file_path",
        "storage_path",
        "fitted_pipeline",
        "user_id",
        "hashed_password",
    }

    assert forbidden_fields.isdisjoint(body)

    assert registered_model.artifact_filename not in (
        response.text
    )

    assert str(artifact_path) not in response.text


def test_model_list_hides_internal_storage_fields(
    client,
    owner,
    registered_model,
    artifact_path,
):
    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    model = response.json()["models"][0]

    assert set(model) == {
        "id",
        "training_run_id",
        "experiment_id",
        "model_name",
        "version",
        "best_cv_score",
        "selection_metric",
        "artifact_size_bytes",
        "serialization_format",
        "class_labels",
        "created_at",
    }

    assert registered_model.artifact_filename not in (
        response.text
    )

    assert str(artifact_path) not in response.text

# ============================================================
# Group D: Artifact download correctness
# ============================================================


def test_download_registered_model(
    client,
    owner,
    download_url,
    artifact_path,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.content

    assert response.content == artifact_path.read_bytes()

    assert_no_cache(response)


def test_download_content_type_and_length(
    client,
    owner,
    registered_model,
    download_url,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.headers["content-type"] == (
        "application/octet-stream"
    )

    assert int(
        response.headers["content-length"]
    ) == registered_model.artifact_size_bytes

    assert len(response.content) == (
        registered_model.artifact_size_bytes
    )

    assert response.headers[
        "x-content-type-options"
    ] == "nosniff"


def test_download_uses_safe_generated_filename(
    client,
    owner,
    registered_model,
    successful_run,
    download_url,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    expected_filename = (
        f"{successful_run['best_model_name']}"
        f"_v{registered_model.version}"
        f"_{registered_model.id.hex}.joblib"
    )

    assert response.headers[
        "content-disposition"
    ] == f'attachment; filename="{expected_filename}"'

    assert registered_model.artifact_filename not in (
        response.headers["content-disposition"]
    )


def test_downloaded_artifact_checksum_matches_metadata(
    client,
    owner,
    registered_model,
    download_url,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    actual_checksum = hashlib.sha256(
        response.content
    ).hexdigest()

    assert actual_checksum == (
        registered_model.artifact_checksum
    )


def test_downloaded_artifact_contains_complete_pipeline(
    client,
    owner,
    download_url,
):
    from sklearn.pipeline import Pipeline
    from sklearn.utils.validation import check_is_fitted

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    pipeline = joblib.load(
        BytesIO(response.content)
    )

    assert isinstance(pipeline, Pipeline)

    assert list(pipeline.named_steps) == [
        "preprocessor",
        "model",
    ]

    check_is_fitted(
        pipeline.named_steps["preprocessor"]
    )

    check_is_fitted(
        pipeline.named_steps["model"]
    )


def test_downloaded_pipeline_prediction_equivalence(
    client,
    owner,
    registered_model,
    dataset_settings,
    download_url,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    downloaded_pipeline = joblib.load(
        BytesIO(response.content)
    )

    original_pipeline = load_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        settings=dataset_settings,
    )

    features = load_iris(
        as_frame=True
    ).data

    np.testing.assert_array_equal(
        downloaded_pipeline.predict(features),
        original_pipeline.predict(features),
    )

    np.testing.assert_array_equal(
        downloaded_pipeline.classes_,
        original_pipeline.classes_,
    )


def test_downloaded_pipeline_handles_missing_features_values(
    client,
    owner,
    registered_model,
    dataset_settings,
    download_url,
):
    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    downloaded_pipeline = joblib.load(
        BytesIO(response.content)
    )

    original_pipeline = load_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        settings=dataset_settings,
    )

    features = load_iris(
        as_frame=True
    ).data.iloc[:5].copy()

    features.iloc[0, 0] = np.nan
    features.iloc[1, 1] = np.inf
    features.iloc[2, 2] = -np.inf

    np.testing.assert_array_equal(
        downloaded_pipeline.predict(features),
        original_pipeline.predict(features),
    )


def test_download_does_not_deserialize_artifact(
    client,
    owner,
    download_url,
    artifact_path,
    monkeypatch,
):
    def forbidden_deserialization(*args, **kwargs):
        pytest.fail(
            "Download endpoint must not deserialize artifacts."
        )

    monkeypatch.setattr(
        joblib,
        "load",
        forbidden_deserialization,
    )

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.content == artifact_path.read_bytes()

# ============================================================
# Group E: Download security and artifact integrity
# ============================================================


def test_download_missing_artifact_returns_503(
    client,
    owner,
    registered_model,
    artifact_path,
    download_url,
    db_session,
):
    model_id = registered_model.id

    artifact_path.unlink()

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        503,
        "Registered model artifact is unavailable.",
    )

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is not None


def test_download_modified_artifact_size_returns_503(
    client,
    owner,
    artifact_path,
    download_url,
):
    with artifact_path.open("ab") as destination:
        destination.write(b"unexpected-data")

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        503,
        "Registered model artifact is unavailable.",
    )


def test_download_same_size_corruption_returns_503(
    client,
    owner,
    registered_model,
    artifact_path,
    download_url,
):
    original_content = artifact_path.read_bytes()

    modified_content = bytearray(original_content)

    modified_content[0] ^= 0xFF

    artifact_path.write_bytes(modified_content)

    assert artifact_path.stat().st_size == (
        registered_model.artifact_size_bytes
    )

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        503,
        "Registered model artifact is unavailable.",
    )


def test_download_rejects_symbolic_link(
    client,
    owner,
    artifact_path,
    download_url,
    tmp_path,
):
    original_content = artifact_path.read_bytes()

    external_file = tmp_path / "external.joblib"

    external_file.write_bytes(original_content)

    artifact_path.unlink()

    artifact_path.symlink_to(external_file)

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        503,
        "Registered model artifact is unavailable.",
    )

    assert external_file.read_bytes() == original_content


def test_download_failure_hides_internal_storage_details(
    client,
    owner,
    registered_model,
    artifact_path,
    download_url,
):
    artifact_path.unlink()

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 503

    assert str(artifact_path) not in response.text

    assert registered_model.artifact_filename not in (
        response.text
    )

    assert registered_model.artifact_checksum not in (
        response.text
    )

    assert "Traceback" not in response.text


def test_foreign_download_rejected_before_artifact_opening(
    client,
    other_user,
    download_url,
    monkeypatch,
):
    def forbidden_artifact_opening(*args, **kwargs):
        pytest.fail(
            "Unauthorized request reached artifact storage."
        )

    monkeypatch.setattr(
        registry_service,
        "open_registered_model_download",
        forbidden_artifact_opening,
    )

    response = client.get(
        download_url,
        headers=other_user["headers"],
    )

    assert_error_response(
        response,
        404,
        "Registered model not found.",
    )

# ============================================================
# Group F: Streaming and resource management
# ============================================================


def test_download_closes_verified_file(
    client,
    owner,
    download_url,
    monkeypatch,
):
    opened_files = []

    original_open = (
        registry_service.open_registered_model_download
    )

    @contextmanager
    def tracked_open(*args, **kwargs):
        with original_open(*args, **kwargs) as source:
            opened_files.append(source)

            assert not source.closed

            yield source

    monkeypatch.setattr(
        registry_service,
        "open_registered_model_download",
        tracked_open,
    )

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert len(opened_files) == 1

    assert opened_files[0].closed


def test_model_download_chunk_boundaries():
    chunk_size = (
        registry_service.MODEL_DOWNLOAD_CHUNK_SIZE
    )

    content = b"x" * (2 * chunk_size + 137)

    with BytesIO(content) as source:
        chunks = list(
            registry_service.iter_model_download_chunks(
                source
            )
        )

    assert len(chunks) == 3

    assert len(chunks[0]) == chunk_size

    assert len(chunks[1]) == chunk_size

    assert len(chunks[2]) == 137

    assert b"".join(chunks) == content


def test_download_streams_multiple_chunks(
    client,
    owner,
    download_url,
    artifact_path,
    monkeypatch,
):
    monkeypatch.setattr(
        registry_service,
        "MODEL_DOWNLOAD_CHUNK_SIZE",
        64,
    )

    original_iterator = (
        registry_service.iter_model_download_chunks
    )

    chunk_sizes = []

    def tracked_iterator(source):
        for chunk in original_iterator(source):
            chunk_sizes.append(len(chunk))

            yield chunk

    monkeypatch.setattr(
        registry_service,
        "iter_model_download_chunks",
        tracked_iterator,
    )

    response = client.get(
        download_url,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert len(chunk_sizes) > 1

    assert all(
        0 < size <= 64
        for size in chunk_sizes
    )

    assert response.content == artifact_path.read_bytes()

@pytest.mark.parametrize(
    "failure_stage",
    ["headers", "body"],
)
def test_streaming_response_closes_resources_on_send_failure(
    failure_stage,
):
    source = BytesIO(b"example-model-artifact")

    resources = ExitStack()

    resources.enter_context(source)

    response = ModelArtifactStreamingResponse(
        registry_service.iter_model_download_chunks(
            source
        ),
        resource_stack=resources,
        media_type="application/octet-stream",
    )

    async def receive():
        await asyncio.Event().wait()

    async def send(message):
        if (
            failure_stage == "headers"
            and message["type"] == "http.response.start"
        ):
            raise OSError("Simulated connection failure.")

        if (
            failure_stage == "body"
            and message["type"] == "http.response.body"
        ):
            raise OSError("Simulated client disconnect.")

    scope = {
        "type": "http",
        "asgi": {
            "version": "3.0",
            "spec_version": "2.4",
        },
    }

    try:
        with pytest.raises(Exception):
            asyncio.run(
                response(scope, receive, send)
            )

        assert source.closed

    finally:
        resources.close()



def test_streaming_response_closes_resources_on_read_failure():
    source = BytesIO(b"example-model-artifact")

    resources = ExitStack()

    resources.enter_context(source)

    def failing_iterator():
        yield source.read(4)

        raise OSError("Simulated artifact read failure.")

    response = ModelArtifactStreamingResponse(
        failing_iterator(),
        resource_stack=resources,
        media_type="application/octet-stream",
    )

    async def receive():
        await asyncio.Event().wait()

    async def send(message):
        pass

    scope = {
        "type": "http",
        "asgi": {
            "version": "3.0",
            "spec_version": "2.4",
        },
    }

    try:
        with pytest.raises(ClientDisconnect) as exc_info:
            asyncio.run(
                response(scope, receive, send)
            )

        original_error = exc_info.value.__context__

        assert isinstance(original_error, OSError)

        assert str(original_error) == (
            "Simulated artifact read failure."
        )

        assert source.closed

    finally:
        resources.close()



def test_streaming_response_closes_on_disconnect_message():
    source = BytesIO(b"example-model-artifact")

    resources = ExitStack()

    resources.enter_context(source)

    response = ModelArtifactStreamingResponse(
        registry_service.iter_model_download_chunks(
            source
        ),
        resource_stack=resources,
        media_type="application/octet-stream",
    )

    async def receive():
        return {"type": "http.disconnect"}

    async def send(message):
        await asyncio.sleep(0)

    scope = {
        "type": "http",
        "asgi": {
            "version": "3.0",
            "spec_version": "2.3",
        },
    }

    try:
        asyncio.run(
            response(scope, receive, send)
        )

        assert source.closed

    finally:
        resources.close()

# ============================================================
# Group G: Model deletion and lifecycle preservation
# ============================================================


def test_delete_registered_model(
    client,
    owner,
    db_session,
    registered_model,
    artifact_path,
    model_url,
):
    model_id = registered_model.id

    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204

    assert response.content == b""

    assert_no_cache(response)

    db_session.expire_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert not artifact_path.exists()


def test_delete_model_preserves_training_history(
    client,
    owner,
    db_session,
    registered_model,
    model_url,
):
    run_id = registered_model.training_run_id

    experiment_id = registered_model.experiment_id

    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204

    history_response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment_id}/runs/{run_id}",
        headers=owner["headers"],
    )

    assert history_response.status_code == 200

    assert history_response.json()["status"] == "succeeded"

    db_session.expire_all()

    stored_experiment = db_session.get(
        Experiment,
        experiment_id,
    )

    assert stored_experiment.last_model_version == 1


def test_deleted_model_cannot_be_retrieved_or_downloaded(
    client,
    owner,
    model_url,
    download_url,
):
    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204

    for url in (model_url, download_url):
        response = client.get(
            url,
            headers=owner["headers"],
        )

        assert_error_response(
            response,
            404,
            "Registered model not found.",
        )


def test_deleted_model_disappears_from_registry(
    client,
    owner,
    model_url,
):
    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204

    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.json()["models"] == []

    assert response.json()["total"] == 0


def test_repeated_model_deletion_returns_404(
    client,
    owner,
    model_url,
):
    first_response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert first_response.status_code == 204

    second_response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert_error_response(
        second_response,
        404,
        "Registered model not found.",
    )


def test_retraining_after_model_deletion_preserves_versioning(
    client,
    owner,
    experiment,
    model_url,
):
    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204

    training_response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert training_response.status_code == 201

    assert training_response.json()["status"] == "succeeded"

    response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    assert body["total"] == 1

    assert body["models"][0]["version"] == 2

    assert body["models"][0]["training_run_id"] == (
        training_response.json()["id"]
    )


def test_delete_model_with_missing_artifact(
    client,
    owner,
    artifact_path,
    model_url,
):
    artifact_path.unlink()

    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert response.status_code == 204


def test_experiment_can_be_deleted_after_model_removal(
    client,
    owner,
    experiment,
    model_url,
):
    experiment_url = (
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
    )

    blocked_response = client.delete(
        experiment_url,
        headers=owner["headers"],
    )

    assert blocked_response.status_code == 409

    model_response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert model_response.status_code == 204

    experiment_response = client.delete(
        experiment_url,
        headers=owner["headers"],
    )

    assert experiment_response.status_code == 204

# ============================================================
# Group H: Error handling and sanitized responses
# ============================================================


@pytest.mark.parametrize(
    "method,suffix,service_function",
    [
        (
            "GET",
            "",
            "list_registered_models",
        ),
        (
            "GET",
            "/{model_id}",
            "get_registered_model",
        ),
        (
            "GET",
            "/{model_id}/download",
            "get_model_download_metadata",
        ),
        (
            "DELETE",
            "/{model_id}",
            "delete_registered_model",
        ),
    ],
)
def test_model_database_errors_are_sanitized(
    client,
    owner,
    monkeypatch,
    method,
    suffix,
    service_function,
):
    def simulated_database_failure(*args, **kwargs):
        raise SQLAlchemyError(
            "Sensitive internal database information."
        )

    monkeypatch.setattr(
        registry_service,
        service_function,
        simulated_database_failure,
    )

    url = MODEL_PREFIX + suffix.format(
        model_id=uuid4()
    )

    response = client.request(
        method,
        url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        500,
        "Model registry operation could not be completed.",
    )

    assert (
        "Sensitive internal database information"
        not in response.text
    )


def test_model_deletion_persistence_failure_returns_503(
    client,
    owner,
    model_url,
    artifact_path,
    monkeypatch,
):
    def simulated_persistence_failure(*args, **kwargs):
        raise ModelRegistryPersistenceError(
            "Simulated uncertain commit outcome."
        )

    monkeypatch.setattr(
        registry_service,
        "delete_registered_model",
        simulated_persistence_failure,
    )

    response = client.delete(
        model_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        503,
        (
            "Model deletion could not be confirmed. "
            "Check the model registry before retrying."
        ),
    )

    assert artifact_path.is_file()


def test_model_registry_recovers_after_service_failure(
    client,
    owner,
    registered_model,
    monkeypatch,
):
    def simulated_database_failure(*args, **kwargs):
        raise SQLAlchemyError(
            "Temporary service failure."
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            registry_service,
            "list_registered_models",
            simulated_database_failure,
        )

        failed_response = client.get(
            MODEL_PREFIX,
            headers=owner["headers"],
        )

        assert failed_response.status_code == 500

    recovered_response = client.get(
        MODEL_PREFIX,
        headers=owner["headers"],
    )

    assert recovered_response.status_code == 200

    assert recovered_response.json()["total"] == 1

@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/{model_id}"),
        ("GET", "/{model_id}/download"),
        ("DELETE", "/{model_id}"),
    ],
)
def test_model_endpoints_reject_expired_access_token(
    client,
    owner,
    dataset_settings,
    method,
    suffix,
):
    from datetime import datetime, timedelta, timezone

    import jwt

    now = datetime.now(timezone.utc)

    expired_token = jwt.encode(
        {
            "sub": str(owner["id"]),
            "iat": now - timedelta(hours=2),
            "nbf": now - timedelta(hours=2),
            "exp": now - timedelta(hours=1),
            "iss": dataset_settings.jwt_issuer,
            "aud": dataset_settings.jwt_audience,
            "jti": str(uuid4()),
            "token_type": "access",
        },
        dataset_settings.jwt_signing_key,
        algorithm="HS256",
    )

    url = MODEL_PREFIX + suffix.format(
        model_id=uuid4()
    )

    response = client.request(
        method,
        url,
        headers={
            "Authorization": f"Bearer {expired_token}",
        },
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )
