from uuid import UUID, uuid4

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import select, func

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import User, Dataset, Experiment

from app.schemas.training import ExperimentConfig

pytestmark = pytest.mark.integration

AUTH_PREFIX = "/api/v1/auth"
DATASET_PREFIX = "/api/v1/datasets"


VALID_CSV = (
    b"name,age,salary\n"
    b"Alice,25,50000\n"
    b"Bob,30,65000\n"
    b"Charlie,28,\n"
)


@pytest.fixture
def dataset_settings(tmp_path):

    return get_settings().model_copy(
        update={
            "dataset_storage_dir": tmp_path,
            "max_dataset_size_mb": 1,
            "max_dataset_rows": 100,
            "max_dataset_columns": 10,
            "default_preview_rows": 2,
            "max_preview_rows": 5
        }
    )


@pytest.fixture
def client(db_session, dataset_settings):

    def override_get_db():
        yield db_session

    def override_get_settings():
        return dataset_settings

    previous_overrides = app.dependency_overrides.copy()

    app.dependency_overrides[get_db] = override_get_db

    app.dependency_overrides[get_settings] = (
        override_get_settings
    )

    try:

        with TestClient(app) as test_client:
            yield test_client

    finally:

        app.dependency_overrides.clear()

        app.dependency_overrides.update(
            previous_overrides
        )


def create_authenticated_account(client):

    payload = {
        "full_name": "Dataset API Test User",
        "email": f"{uuid4().hex}@example.com",
        "password": "ExamplePassword123!"
    }

    registration = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert registration.status_code == 201

    login = client.post(
        f"{AUTH_PREFIX}/login",
        json={
            "email": payload["email"],
            "password": payload["password"]
        }
    )

    assert login.status_code == 200

    token = login.json()["access_token"]

    return {
        "id": UUID(registration.json()["id"]),
        "headers": {
            "Authorization": f"Bearer {token}"
        }
    }


@pytest.fixture
def owner(client):

    return create_authenticated_account(client)


@pytest.fixture
def other_user(client):

    return create_authenticated_account(client)


def upload_csv(
    client,
    headers,
    content=VALID_CSV,
    filename="employees.csv"
):

    return client.post(
        DATASET_PREFIX,
        headers=headers,
        files={
            "file": (
                filename,
                content,
                "text/csv"
            )
        }
    )


@pytest.fixture
def uploaded_dataset(client, owner):

    response = upload_csv(
        client,
        owner["headers"]
    )

    assert response.status_code == 201

    return response.json()


def assert_no_cache(response):

    assert response.headers["cache-control"] == "no-store"

    assert response.headers["pragma"] == "no-cache"


# Authentication tests

@pytest.mark.parametrize(
    "method,path",
    [
        ("POST", ""),
        ("GET", ""),
        ("GET", "/{id}"),
        ("GET", "/{id}/preview"),
        ("DELETE", "/{id}")
    ]
)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"}
    ]
)
def test_dataset_endpoints_require_authentication(
    client,
    method,
    path,
    headers
):

    path = path.replace("{id}", str(uuid4()))

    kwargs = {"headers": headers}

    if method == "POST":

        kwargs["files"] = {
            "file": (
                "employees.csv",
                VALID_CSV,
                "text/csv"
            )
        }

    response = client.request(
        method,
        DATASET_PREFIX + path,
        **kwargs
    )

    assert response.status_code == 401

    assert response.json() == {
        "detail": "Could not validate credentials."
    }

    assert response.headers["www-authenticate"] == "Bearer"


def test_inactive_user_cannot_access_datasets(
    client,
    db_session,
    owner
):

    user = db_session.get(
        User,
        owner["id"]
    )

    user.is_active = False

    db_session.commit()

    response = client.get(
        DATASET_PREFIX,
        headers=owner["headers"]
    )

    assert response.status_code == 401


# Upload tests

def test_successful_dataset_upload(
    client,
    owner,
    db_session,
    dataset_settings
):

    response = upload_csv(
        client,
        owner["headers"]
    )

    assert response.status_code == 201

    body = response.json()

    dataset_id = UUID(body["id"])

    assert body["name"] == "employees"
    assert body["original_filename"] == "employees.csv"
    assert body["row_count"] == 3
    assert body["column_count"] == 3

    assert body["file_size_bytes"] == len(VALID_CSV)

    assert body["column_names"] == [
        "name",
        "age",
        "salary"
    ]

    assert len(body["sha256_checksum"]) == 64

    assert_no_cache(response)

    dataset = db_session.get(
        Dataset,
        dataset_id
    )

    assert dataset is not None
    assert dataset.user_id == owner["id"]

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.read_bytes() == VALID_CSV


def test_upload_response_hides_internal_fields(
    uploaded_dataset
):

    assert set(uploaded_dataset) == {
        "id",
        "name",
        "original_filename",
        "file_size_bytes",
        "row_count",
        "column_count",
        "column_names",
        "column_types",
        "sha256_checksum",
        "created_at",
        "updated_at"
    }


@pytest.mark.parametrize(
    "filename,content",
    [
        ("empty.csv", b""),
        ("header_only.csv", b"name,age\n"),
        ("duplicate.csv", b"name,name\nAlice,Bob\n"),
        ("short_row.csv", b"name,age\nAlice\n"),
        ("long_row.csv", b"name,age\nAlice,25,extra\n"),
        ("invalid_encoding.csv", b"name,age\n\xff,25\n"),
        ("document.pdf", VALID_CSV),
        ("malformed.csv", b'name,age\n"Alice,25\n')
    ]
)
def test_invalid_upload_rejected(
    client,
    owner,
    db_session,
    dataset_settings,
    filename,
    content
):

    response = upload_csv(
        client,
        owner["headers"],
        content=content,
        filename=filename
    )

    assert response.status_code == 400

    assert isinstance(
        response.json()["detail"],
        str
    )

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(Dataset)
        .where(Dataset.user_id == owner["id"])
    )

    assert count == 0


def test_oversized_upload(
    client,
    owner,
    dataset_settings
):

    content = b"a" * (
        dataset_settings.max_dataset_size_bytes + 1
    )

    response = upload_csv(
        client,
        owner["headers"],
        content=content,
        filename="large.csv"
    )

    assert response.status_code == 413

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )


def test_missing_upload_file(
    client,
    owner
):

    response = client.post(
        DATASET_PREFIX,
        headers=owner["headers"]
    )

    assert response.status_code == 422

    assert response.json() == {
        "detail": "Invalid request data."
    }


# Dataset listing tests

def test_empty_dataset_list(client, owner):

    response = client.get(
        DATASET_PREFIX,
        headers=owner["headers"]
    )

    assert response.status_code == 200

    assert response.json() == {
        "datasets": [],
        "total": 0,
        "limit": 20,
        "offset": 0
    }

    assert_no_cache(response)


def test_dataset_list_isolation(
    client,
    owner,
    other_user,
    uploaded_dataset
):

    other_upload = upload_csv(
        client,
        other_user["headers"],
        filename="private.csv"
    )

    assert other_upload.status_code == 201

    response = client.get(
        DATASET_PREFIX,
        headers=owner["headers"]
    )

    assert response.status_code == 200

    body = response.json()

    assert body["total"] == 1

    assert len(body["datasets"]) == 1

    assert (
        body["datasets"][0]["id"]
        == uploaded_dataset["id"]
    )


def test_dataset_list_pagination(
    client,
    owner
):

    for index in range(3):

        response = upload_csv(
            client,
            owner["headers"],
            filename=f"dataset_{index}.csv"
        )

        assert response.status_code == 201

    first = client.get(
        DATASET_PREFIX,
        headers=owner["headers"],
        params={"limit": 2, "offset": 0}
    )

    second = client.get(
        DATASET_PREFIX,
        headers=owner["headers"],
        params={"limit": 2, "offset": 2}
    )

    assert first.status_code == 200
    assert second.status_code == 200

    first_body = first.json()
    second_body = second.json()

    assert first_body["total"] == 3
    assert second_body["total"] == 3

    assert len(first_body["datasets"]) == 2
    assert len(second_body["datasets"]) == 1

    first_ids = {
        dataset["id"]
        for dataset in first_body["datasets"]
    }

    second_ids = {
        dataset["id"]
        for dataset in second_body["datasets"]
    }

    assert first_ids.isdisjoint(second_ids)


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"limit": "invalid"},
        {"offset": 2147483648}
    ]
)
def test_invalid_pagination(
    client,
    owner,
    params
):

    response = client.get(
        DATASET_PREFIX,
        headers=owner["headers"],
        params=params
    )

    assert response.status_code == 422


# Dataset details tests

def test_get_dataset(
    client,
    owner,
    uploaded_dataset
):

    response = client.get(
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}",
        headers=owner["headers"]
    )

    assert response.status_code == 200

    assert response.json() == uploaded_dataset

    assert_no_cache(response)


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/preview"),
        ("DELETE", "")
    ]
)
def test_nonexistent_dataset(
    client,
    owner,
    method,
    suffix
):

    response = client.request(
        method,
        f"{DATASET_PREFIX}/{uuid4()}{suffix}",
        headers=owner["headers"]
    )

    assert response.status_code == 404

    assert response.json() == {
        "detail": "Dataset not found."
    }


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/preview"),
        ("DELETE", "")
    ]
)
def test_cross_user_dataset_access_rejected(
    client,
    owner,
    other_user,
    uploaded_dataset,
    method,
    suffix
):

    dataset_id = uploaded_dataset["id"]

    response = client.request(
        method,
        f"{DATASET_PREFIX}/{dataset_id}{suffix}",
        headers=other_user["headers"]
    )

    assert response.status_code == 404

    assert response.json() == {
        "detail": "Dataset not found."
    }

    owner_response = client.get(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"]
    )

    assert owner_response.status_code == 200


@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("GET", "/preview"),
        ("DELETE", "")
    ]
)
def test_invalid_dataset_uuid(
    client,
    owner,
    method,
    suffix
):

    response = client.request(
        method,
        f"{DATASET_PREFIX}/invalid-uuid{suffix}",
        headers=owner["headers"]
    )

    assert response.status_code == 422


# Dataset preview tests

def test_default_preview(
    client,
    owner,
    uploaded_dataset
):

    response = client.get(
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}/preview",
        headers=owner["headers"]
    )

    assert response.status_code == 200

    body = response.json()

    assert body["dataset_id"] == uploaded_dataset["id"]

    assert body["total_rows"] == 3
    assert body["preview_rows"] == 2

    assert body["columns"] == [
        "name",
        "age",
        "salary"
    ]

    assert body["rows"][0] == [
        "Alice",
        25,
        50000
    ]

    assert_no_cache(response)


def test_preview_missing_values(
    client,
    owner,
    uploaded_dataset
):

    response = client.get(
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}/preview",
        headers=owner["headers"],
        params={"rows": 3}
    )

    assert response.status_code == 200

    body = response.json()

    assert body["preview_rows"] == 3

    assert body["rows"][2][2] is None


@pytest.mark.parametrize(
    "rows",
    [0, -1, 6, 1001, "invalid"]
)
def test_invalid_preview_rows(
    client,
    owner,
    uploaded_dataset,
    rows
):

    response = client.get(
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}/preview",
        headers=owner["headers"],
        params={"rows": rows}
    )

    assert response.status_code == 422


def test_preview_missing_file(
    client,
    owner,
    uploaded_dataset,
    db_session,
    dataset_settings
):

    dataset = db_session.get(
        Dataset,
        UUID(uploaded_dataset["id"])
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    file_path.unlink()

    response = client.get(
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}/preview",
        headers=owner["headers"]
    )

    assert response.status_code == 503

    assert response.json() == {
        "detail": "Dataset file is unavailable."
    }


# Dataset deletion tests

def test_delete_dataset(
    client,
    owner,
    uploaded_dataset,
    db_session,
    dataset_settings
):

    dataset_id = UUID(uploaded_dataset["id"])

    dataset = db_session.get(
        Dataset,
        dataset_id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.exists()

    response = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"]
    )

    assert response.status_code == 204

    assert response.content == b""

    assert_no_cache(response)

    assert db_session.get(
        Dataset,
        dataset_id
    ) is None

    assert not file_path.exists()

    lookup = client.get(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"]
    )

    assert lookup.status_code == 404


# Complete end-to-end dataset lifecycle

def test_complete_dataset_lifecycle(
    client,
    owner
):

    headers = owner["headers"]

    upload = upload_csv(
        client,
        headers
    )

    assert upload.status_code == 201

    dataset_id = upload.json()["id"]

    listing = client.get(
        DATASET_PREFIX,
        headers=headers
    )

    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    details = client.get(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=headers
    )

    assert details.status_code == 200

    preview = client.get(
        f"{DATASET_PREFIX}/{dataset_id}/preview",
        headers=headers,
        params={"rows": 3}
    )

    assert preview.status_code == 200

    assert preview.json()["preview_rows"] == 3

    deletion = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=headers
    )

    assert deletion.status_code == 204

    final_listing = client.get(
        DATASET_PREFIX,
        headers=headers
    )

    assert final_listing.status_code == 200

    assert final_listing.json()["total"] == 0

    assert final_listing.json()["datasets"] == []


# ============================================================
# Dataset deletion conflict tests
# ============================================================


@pytest.fixture
def linked_experiment(db_session, uploaded_dataset):
    """Create an experiment referencing the uploaded dataset."""

    configuration = ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": "salary",
            },
        },
    })

    experiment = Experiment(
        dataset_id=UUID(uploaded_dataset["id"]),
        name="Dataset Conflict Test Experiment",
        description="Tests dataset deletion protection.",
        configuration=configuration.model_dump(
            mode="json"
        ),
    )

    db_session.add(experiment)
    db_session.flush()
    db_session.commit()

    return experiment


def test_delete_referenced_dataset_returns_conflict(
    client,
    owner,
    uploaded_dataset,
    linked_experiment,
    db_session,
    dataset_settings,
):
    dataset_id = UUID(uploaded_dataset["id"])

    experiment_id = linked_experiment.id

    stored = db_session.get(
        Dataset,
        dataset_id,
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / stored.storage_filename
    )

    original_content = file_path.read_bytes()

    response = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert response.status_code == 409

    assert response.json() == {
        "detail": (
            "Cannot delete a dataset referenced "
            "by existing experiments."
        )
    }

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset_id,
    ) is not None

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is not None

    assert file_path.is_file()

    assert file_path.read_bytes() == original_content


def test_foreign_user_cannot_discover_dataset_conflict(
    client,
    other_user,
    uploaded_dataset,
    linked_experiment,
    db_session,
):
    dataset_id = UUID(uploaded_dataset["id"])

    experiment_id = linked_experiment.id

    response = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=other_user["headers"],
    )

    assert response.status_code == 404

    assert response.json() == {
        "detail": "Dataset not found."
    }

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset_id,
    ) is not None

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is not None


def test_unauthenticated_user_cannot_delete_referenced_dataset(
    client,
    uploaded_dataset,
    linked_experiment,
    db_session,
):
    dataset_id = UUID(uploaded_dataset["id"])

    response = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
    )

    assert response.status_code == 401

    assert response.json() == {
        "detail": "Could not validate credentials."
    }

    assert db_session.get(
        Dataset,
        dataset_id,
    ) is not None


def test_dataset_remains_accessible_after_conflict(
    client,
    owner,
    uploaded_dataset,
    linked_experiment,
):
    dataset_id = uploaded_dataset["id"]

    deletion = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert deletion.status_code == 409

    metadata = client.get(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert metadata.status_code == 200

    assert metadata.json()["id"] == dataset_id

    assert_no_cache(metadata)

    preview = client.get(
        f"{DATASET_PREFIX}/{dataset_id}/preview",
        headers=owner["headers"],
    )

    assert preview.status_code == 200

    assert preview.json()["dataset_id"] == dataset_id

    assert_no_cache(preview)


def test_dataset_deletion_after_experiment_removal(
    client,
    owner,
    uploaded_dataset,
    linked_experiment,
    db_session,
    dataset_settings,
):
    dataset_id = UUID(uploaded_dataset["id"])

    stored = db_session.get(
        Dataset,
        dataset_id,
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / stored.storage_filename
    )

    assert file_path.is_file()

    blocked = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert blocked.status_code == 409

    db_session.delete(linked_experiment)
    db_session.commit()

    response = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert response.status_code == 204

    assert response.content == b""

    assert_no_cache(response)

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset_id,
    ) is None

    assert not file_path.exists()

    metadata = client.get(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=owner["headers"],
    )

    assert metadata.status_code == 404
