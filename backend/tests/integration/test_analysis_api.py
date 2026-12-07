from uuid import UUID, uuid4

import pytest

from fastapi.testclient import TestClient

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import User, Dataset

from app.schemas.analysis import (
    DatasetAnalysisResponse,
    TargetAnalysisResponse,
)

from app.utils.dataset_storage import (
    get_dataset_file_path,
)

pytestmark = pytest.mark.integration


AUTH_PREFIX = "/api/v1/auth"
DATASET_PREFIX = "/api/v1/datasets"


VALID_CSV = (
    b"age,salary,department,country,churn\n"
    b"20,30000,IT,India,No\n"
    b"25,40000,HR,India,No\n"
    b"30,50000,IT,India,No\n"
    b"35,60000,Finance,India,No\n"
    b"40,70000,IT,India,No\n"
    b"45,,HR,India,No\n"
    b"50,90000,IT,India,No\n"
    b"55,100000,Finance,India,No\n"
    b"60,110000,IT,India,Yes\n"
    b"65,120000,HR,India,Yes\n"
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
            "max_preview_rows": 5,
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

    app.dependency_overrides[get_settings] = override_get_settings

    try:
        with TestClient(app) as test_client:
            yield test_client

    finally:
        app.dependency_overrides.clear()

        app.dependency_overrides.update(previous_overrides)


def create_authenticated_account(client):
    payload = {
        "full_name": "Analysis API Test User",
        "email": f"{uuid4().hex}@example.com",
        "password": "ExamplePassword123!",
    }

    registration = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload,
    )

    assert registration.status_code == 201

    login = client.post(
        f"{AUTH_PREFIX}/login",
        json={
            "email": payload["email"],
            "password": payload["password"],
        },
    )

    assert login.status_code == 200

    token = login.json()["access_token"]

    return {
        "id": UUID(registration.json()["id"]),
        "headers": {"Authorization": f"Bearer {token}"},
    }


@pytest.fixture
def owner(client):
    return create_authenticated_account(client)


@pytest.fixture
def other_user(client):
    return create_authenticated_account(client)


def upload_csv(client, headers):
    return client.post(
        DATASET_PREFIX,
        headers=headers,
        files={
            "file": (
                "customer_churn.csv",
                VALID_CSV,
                "text/csv",
            )
        },
    )


@pytest.fixture
def uploaded_dataset(client, owner):
    response = upload_csv(
        client,
        owner["headers"],
    )

    assert response.status_code == 201

    return response.json()


def analysis_url(dataset_id, operation="dataset"):
    base_url = f"{DATASET_PREFIX}/{dataset_id}/analysis"

    if operation == "target":
        return f"{base_url}/target"

    return base_url


def analysis_params(operation):
    if operation == "target":
        return {"target_column": "churn"}

    return {}


def assert_no_cache(response):
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["pragma"] == "no-cache"


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
    ],
)
def test_analysis_requires_authentication(
    client,
    operation,
    headers,
):
    response = client.get(
        analysis_url(uuid4(), operation),
        headers=headers,
        params=analysis_params(operation),
    )

    assert response.status_code == 401

    assert response.json() == {"detail": "Could not validate credentials."}

    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_inactive_user_cannot_analyze(
    client,
    db_session,
    owner,
    uploaded_dataset,
    operation,
):
    user = db_session.get(
        User,
        owner["id"],
    )

    user.is_active = False

    db_session.commit()

    response = client.get(
        analysis_url(uploaded_dataset["id"], operation),
        headers=owner["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 401


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_foreign_dataset_analysis_rejected(
    client,
    other_user,
    uploaded_dataset,
    operation,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"], operation),
        headers=other_user["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 404

    assert response.json() == {"detail": "Dataset not found."}


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_missing_dataset_analysis_rejected(
    client,
    owner,
    operation,
):
    response = client.get(
        analysis_url(uuid4(), operation),
        headers=owner["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 404

    assert response.json() == {"detail": "Dataset not found."}


def test_successful_dataset_analysis(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"]),
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert_no_cache(response)

    body = response.json()

    report = DatasetAnalysisResponse.model_validate(body)

    assert report.dataset_id == UUID(uploaded_dataset["id"])

    assert report.overview.row_count == 10
    assert report.overview.column_count == 5
    assert report.overview.missing_values == 1
    assert report.overview.missing_percentage == 2.0

    assert len(report.columns) == 5

    assert len(report.numerical_statistics) == 2
    assert len(report.numerical_distributions) == 2
    assert len(report.categorical_statistics) == 3

    assert report.correlations.columns == [
        "age",
        "salary",
    ]

    assert "storage_filename" not in body
    assert "file_path" not in body
    assert "user_id" not in body


def test_analysis_default_parameters(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"]),
        headers=owner["headers"],
    )

    assert response.status_code == 200

    report = DatasetAnalysisResponse.model_validate(response.json())

    for distribution in report.numerical_distributions:
        assert len(distribution.bins) == 10

    department = next(
        item for item in report.categorical_statistics if item.column == "department"
    )

    assert len(department.categories) == 3
    assert department.is_truncated is False


def test_analysis_custom_parameters(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"]),
        headers=owner["headers"],
        params={
            "bins": 5,
            "top_n": 2,
        },
    )

    assert response.status_code == 200

    report = DatasetAnalysisResponse.model_validate(response.json())

    for distribution in report.numerical_distributions:
        assert len(distribution.bins) == 5

    department = next(
        item for item in report.categorical_statistics if item.column == "department"
    )

    assert len(department.categories) == 2
    assert department.is_truncated is True
    assert department.other_count == 2


def test_successful_target_analysis(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"], "target"),
        headers=owner["headers"],
        params={"target_column": "churn"},
    )

    assert response.status_code == 200

    assert_no_cache(response)

    body = response.json()

    report = TargetAnalysisResponse.model_validate(body)

    assert report.dataset_id == UUID(uploaded_dataset["id"])

    assert report.target_column == "churn"
    assert report.class_count == 2
    assert report.majority_class_count == 8
    assert report.minority_class_count == 2
    assert report.imbalance_ratio == 4.0
    assert report.majority_baseline_accuracy == 80.0

    assert report.is_imbalanced is True
    assert report.is_classification_candidate is True

    assert "storage_filename" not in body
    assert "file_path" not in body
    assert "user_id" not in body


def test_unsuitable_target_returns_successful_report(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"], "target"),
        headers=owner["headers"],
        params={"target_column": "country"},
    )

    assert response.status_code == 200

    report = TargetAnalysisResponse.model_validate(response.json())

    assert report.class_count == 1
    assert report.is_classification_candidate is False
    assert report.blockers


def test_nonexistent_target_returns_bad_request(
    client,
    owner,
    uploaded_dataset,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"], "target"),
        headers=owner["headers"],
        params={"target_column": "nonexistent"},
    )

    assert response.status_code == 400

    assert response.json() == {"detail": "Target column does not exist."}


@pytest.mark.parametrize(
    "params",
    [
        {"bins": 0},
        {"bins": 51},
        {"bins": "abc"},
        {"bins": 2.5},
        {"top_n": 0},
        {"top_n": 51},
        {"top_n": "abc"},
        {"top_n": 2.5},
    ],
)
def test_invalid_analysis_parameters(
    client,
    owner,
    uploaded_dataset,
    params,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"]),
        headers=owner["headers"],
        params=params,
    )

    assert response.status_code == 422

    assert response.json() == {"detail": "Invalid request data."}


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"target_column": ""},
    ],
)
def test_invalid_target_query_parameter(
    client,
    owner,
    uploaded_dataset,
    params,
):
    response = client.get(
        analysis_url(uploaded_dataset["id"], "target"),
        headers=owner["headers"],
        params=params,
    )

    assert response.status_code == 422

    assert response.json() == {"detail": "Invalid request data."}


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_invalid_dataset_uuid(
    client,
    owner,
    operation,
):
    response = client.get(
        analysis_url("invalid-uuid", operation),
        headers=owner["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 422

    assert response.json() == {"detail": "Invalid request data."}


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
@pytest.mark.parametrize(
    "damage",
    ["missing", "corrupted"],
)
def test_unavailable_dataset_file(
    client,
    db_session,
    owner,
    uploaded_dataset,
    dataset_settings,
    operation,
    damage,
):
    dataset = db_session.get(
        Dataset,
        UUID(uploaded_dataset["id"]),
    )

    assert dataset is not None

    file_path = get_dataset_file_path(
        dataset.storage_filename,
        dataset_settings,
    )

    if damage == "missing":
        file_path.unlink()

    else:
        original = file_path.read_bytes()

        modified = original.replace(
            b"30000",
            b"99999",
            1,
        )

        assert modified != original
        assert len(modified) == len(original)

        file_path.write_bytes(modified)

    response = client.get(
        analysis_url(dataset.id, operation),
        headers=owner["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 503

    assert response.json() == {"detail": "Dataset file is unavailable."}


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_internal_analysis_failure(
    client,
    owner,
    uploaded_dataset,
    operation,
    monkeypatch,
    caplog,
):
    def failing_service(*args, **kwargs):
        raise OSError("Internal storage failure test")

    service_name = (
        "get_target_analysis" if operation == "target" else "get_dataset_analysis"
    )

    monkeypatch.setattr(
        f"app.routers.analysis.{service_name}",
        failing_service,
    )

    response = client.get(
        analysis_url(uploaded_dataset["id"], operation),
        headers=owner["headers"],
        params=analysis_params(operation),
    )

    assert response.status_code == 500

    assert response.json() == {"detail": "Dataset analysis could not be completed."}

    assert "Internal storage failure test" not in response.text

    assert "Dataset analysis operation failed." in caplog.text


def test_complete_analysis_lifecycle(client):
    account = create_authenticated_account(client)

    headers = account["headers"]

    upload = upload_csv(
        client,
        headers,
    )

    assert upload.status_code == 201

    dataset_id = upload.json()["id"]

    analysis = client.get(
        analysis_url(dataset_id),
        headers=headers,
    )

    assert analysis.status_code == 200
    assert analysis.json()["overview"]["row_count"] == 10

    target = client.get(
        analysis_url(dataset_id, "target"),
        headers=headers,
        params={"target_column": "churn"},
    )

    assert target.status_code == 200

    assert target.json()["is_classification_candidate"] is True

    deletion = client.delete(
        f"{DATASET_PREFIX}/{dataset_id}",
        headers=headers,
    )

    assert deletion.status_code == 204

    for operation in ["dataset", "target"]:
        response = client.get(
            analysis_url(dataset_id, operation),
            headers=headers,
            params=analysis_params(operation),
        )

        assert response.status_code == 404
