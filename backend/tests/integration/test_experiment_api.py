
from uuid import UUID, uuid4

import pytest

from fastapi.testclient import TestClient

from sqlalchemy import select, func
from sqlalchemy.exc import SQLAlchemyError

from sklearn.datasets import load_iris

from app.config import get_settings
from app.database import get_db
from app.main import app

from app.models import (
    User,
    Dataset,
    Experiment,
    TrainingRun,
    RegisteredModel,

)
from app.services.registered_model import (
    delete_registered_model,
)

from app.schemas.experiment import (
    ExperimentResponse,
    ExperimentListResponse,
)

from app.schemas.training_run import (
    TrainingRunResponse,
    TrainingRunListResponse,
)

from app.services.training_run import (
    create_running_training_run,
    TrainingRunPersistenceError,
)


pytestmark = pytest.mark.integration


AUTH_PREFIX = "/api/v1/auth"
DATASET_PREFIX = "/api/v1/datasets"
EXPERIMENT_PREFIX = "/api/v1/experiments"


# ============================================================
# Test datasets and configuration
# ============================================================


VALID_CSV = (
    load_iris(as_frame=True)
    .frame
    .to_csv(index=False)
    .encode("utf-8")
)


SINGLE_CLASS_CSV = (
    b"age,salary,target\n"
    b"20,30000,0\n"
    b"25,40000,0\n"
    b"30,50000,0\n"
    b"35,60000,0\n"
    b"40,70000,0\n"
    b"45,80000,0\n"
)


def make_configuration(
    target_column="target",
    excluded_columns=None,
    selected_models=None,
    selection_metric="f1_macro",
):
    """Create a valid experiment configuration."""

    if excluded_columns is None:
        excluded_columns = []

    if selected_models is None:
        selected_models = [
            "logistic_regression",
            "knn",
            "decision_tree",
            "random_forest",
            "svm",
        ]

    return {
        "data_preparation": {
            "feature_selection": {
                "target_column": target_column,
                "excluded_columns": excluded_columns,
            },
            "split": {
                "test_size": 0.2,
                "random_state": 42,
            },
        },
        "training": {
            "selected_models": selected_models,
            "selection_metric": selection_metric,
            "random_state": 42,
            "cross_validation": {
                "n_splits": 5,
                "random_state": 42,
            },
        },
    }


# ============================================================
# Test application fixtures
# ============================================================



@pytest.fixture
def dataset_settings(tmp_path):
    return get_settings().model_copy(
        update={
            "dataset_storage_dir": tmp_path / "datasets",
            "model_storage_dir": tmp_path / "models",
            "max_dataset_size_mb": 1,
            "max_dataset_rows": 1000,
            "max_dataset_columns": 20,
            "default_preview_rows": 5,
            "max_preview_rows": 10,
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


# ============================================================
# Authentication helpers
# ============================================================


def create_authenticated_account(client):

    payload = {
        "full_name": "Experiment API Test User",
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
        "headers": {
            "Authorization": f"Bearer {token}",
        },
    }


@pytest.fixture
def owner(client):
    return create_authenticated_account(client)


@pytest.fixture
def other_user(client):
    return create_authenticated_account(client)


# ============================================================
# Dataset helpers
# ============================================================


def upload_csv(
    client,
    headers,
    content=VALID_CSV,
    filename="iris.csv",
):

    return client.post(
        DATASET_PREFIX,
        headers=headers,
        files={
            "file": (
                filename,
                content,
                "text/csv",
            ),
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


@pytest.fixture
def foreign_dataset(client, other_user):

    response = upload_csv(
        client,
        other_user["headers"],
    )

    assert response.status_code == 201

    return response.json()


# ============================================================
# Experiment helpers
# ============================================================


def make_experiment_payload(
    dataset_id,
    name="Iris Classification Experiment",
    description="Automated classification test.",
    configuration=None,
):

    if configuration is None:
        configuration = make_configuration()

    return {
        "dataset_id": str(dataset_id),
        "name": name,
        "description": description,
        "configuration": configuration,
    }


def create_experiment_request(
    client,
    headers,
    dataset_id,
    **kwargs,
):

    return client.post(
        EXPERIMENT_PREFIX,
        headers=headers,
        json=make_experiment_payload(
            dataset_id=dataset_id,
            **kwargs,
        ),
    )


@pytest.fixture
def experiment(client, owner, uploaded_dataset):

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
    )

    assert response.status_code == 201

    return response.json()


@pytest.fixture
def foreign_experiment(
    client,
    other_user,
    foreign_dataset,
):

    response = create_experiment_request(
        client=client,
        headers=other_user["headers"],
        dataset_id=foreign_dataset["id"],
    )

    assert response.status_code == 201

    return response.json()


# ============================================================
# Training run helpers
# ============================================================


def execute_training_request(
    client,
    headers,
    experiment_id,
):

    return client.post(
        f"{EXPERIMENT_PREFIX}/{experiment_id}/runs",
        headers=headers,
    )


@pytest.fixture
def successful_run(client, owner, experiment):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert response.status_code == 201

    body = response.json()

    assert body["status"] == "succeeded"

    return body


@pytest.fixture
def active_run(db_session, owner, experiment):

    return create_running_training_run(
        db=db_session,
        user_id=owner["id"],
        experiment_id=UUID(experiment["id"]),
    )


# ============================================================
# Common response assertions
# ============================================================


def assert_no_cache(response):

    assert response.headers["cache-control"] == "no-store"

    assert response.headers["pragma"] == "no-cache"


def assert_error_response(
    response,
    expected_status,
    expected_detail,
):

    assert response.status_code == expected_status

    assert response.json() == {
        "detail": expected_detail,
    }

# ============================================================
# Authentication and security tests
# ============================================================


@pytest.mark.parametrize(
    "method,path",
    [
        ("POST", ""),
        ("GET", ""),
        ("GET", "/{experiment_id}"),
        ("PATCH", "/{experiment_id}"),
        ("DELETE", "/{experiment_id}"),
        ("POST", "/{experiment_id}/runs"),
        ("GET", "/{experiment_id}/runs"),
        (
            "GET",
            "/{experiment_id}/runs/{run_id}",
        ),
    ],
)
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
    ],
)
def test_experiment_endpoints_require_authentication(
    client,
    method,
    path,
    headers,
):

    path = path.format(
        experiment_id=uuid4(),
        run_id=uuid4(),
    )

    kwargs = {
        "headers": headers,
    }

    if method == "POST" and path == "":

        kwargs["json"] = make_experiment_payload(
            dataset_id=uuid4(),
        )

    elif method == "PATCH":

        kwargs["json"] = {
            "name": "Unauthorized update",
        }

    response = client.request(
        method,
        EXPERIMENT_PREFIX + path,
        **kwargs,
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )

    assert response.headers["www-authenticate"] == "Bearer"

def test_inactive_user_cannot_access_experiments(
    client,
    db_session,
    owner,
):

    user = db_session.get(
        User,
        owner["id"],
    )

    user.is_active = False

    db_session.commit()

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )


def test_deleted_user_cannot_access_experiments(
    client,
    db_session,
    owner,
):

    user = db_session.get(
        User,
        owner["id"],
    )

    db_session.delete(user)

    db_session.commit()

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        401,
        "Could not validate credentials.",
    )

def test_cannot_create_experiment_for_foreign_dataset(
    client,
    owner,
    foreign_dataset,
):

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=foreign_dataset["id"],
    )

    assert_error_response(
        response,
        404,
        "Dataset not found.",
    )

@pytest.mark.parametrize(
    "method,suffix",
    [
        ("GET", ""),
        ("PATCH", ""),
        ("DELETE", ""),
        ("POST", "/runs"),
        ("GET", "/runs"),
        ("GET", "/runs/{run_id}"),
    ],
)
def test_foreign_experiment_access_rejected(
    client,
    other_user,
    experiment,
    method,
    suffix,
):

    suffix = suffix.format(
        run_id=uuid4(),
    )

    path = (
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"{suffix}"
    )

    kwargs = {
        "headers": other_user["headers"],
    }

    if method == "PATCH":

        kwargs["json"] = {
            "name": "Unauthorized modification",
        }

    response = client.request(
        method,
        path,
        **kwargs,
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )

def test_experiment_list_excludes_foreign_experiments(
    client,
    owner,
    experiment,
    foreign_experiment,
):

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    experiment_ids = {
        item["id"]
        for item in body["experiments"]
    }

    assert experiment["id"] in experiment_ids

    assert foreign_experiment["id"] not in experiment_ids

    assert body["total"] == 1

    assert_no_cache(response)

def test_training_run_cannot_be_accessed_through_wrong_experiment(
    client,
    owner,
    uploaded_dataset,
    successful_run,
):

    second_experiment = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
        name="Second Experiment",
    )

    assert second_experiment.status_code == 201

    second_experiment_id = second_experiment.json()["id"]

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{second_experiment_id}"
        f"/runs/{successful_run['id']}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Training run not found.",
    )


def test_foreign_training_run_details_rejected(
    client,
    other_user,
    experiment,
    successful_run,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"/runs/{successful_run['id']}",
        headers=other_user["headers"],
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )

# ============================================================
# Experiment creation tests
# ============================================================


def test_successful_experiment_creation(
    client,
    owner,
    uploaded_dataset,
    db_session,
):

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
    )

    assert response.status_code == 201

    body = response.json()

    validated = ExperimentResponse.model_validate(body)

    assert body["dataset_id"] == uploaded_dataset["id"]
    assert body["name"] == "Iris Classification Experiment"
    assert body["description"] == "Automated classification test."

    assert (
        validated.configuration
        .data_preparation
        .feature_selection
        .target_column
        == "target"
    )

    stored = db_session.get(
        Experiment,
        UUID(body["id"]),
    )

    assert stored is not None
    assert stored.dataset_id == UUID(uploaded_dataset["id"])
    assert stored.name == body["name"]
    assert stored.description == body["description"]
    assert stored.configuration == body["configuration"]

    assert_no_cache(response)


def test_create_experiment_for_missing_dataset(
    client,
    owner,
):

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uuid4(),
    )

    assert_error_response(
        response,
        404,
        "Dataset not found.",
    )


@pytest.mark.parametrize(
    "configuration,expected_detail",
    [
        (
            make_configuration(
                target_column="nonexistent_target",
            ),
            "Target column does not exist in the dataset.",
        ),
        (
            make_configuration(
                excluded_columns=["nonexistent_feature"],
            ),
            "One or more excluded columns do not exist in the dataset.",
        ),
        (
            make_configuration(
                excluded_columns=[
                    "sepal length (cm)",
                    "sepal width (cm)",
                    "petal length (cm)",
                    "petal width (cm)",
                ],
            ),
            "At least one feature column must remain after feature selection.",
        ),
    ],
)
def test_invalid_experiment_configuration_rejected(
    client,
    owner,
    uploaded_dataset,
    db_session,
    configuration,
    expected_detail,
):

    dataset_id = UUID(uploaded_dataset["id"])

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=dataset_id,
        configuration=configuration,
    )

    assert_error_response(
        response,
        400,
        expected_detail,
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(Experiment)
        .where(Experiment.dataset_id == dataset_id)
    )

    assert count == 0


@pytest.mark.parametrize(
    "field,value",
    [
        ("name", ""),
        ("name", "   "),
        ("name", "x" * 151),
        ("name", None),
        ("description", "x" * 2001),
        ("dataset_id", "invalid-uuid"),
        ("configuration", None),
        ("configuration", {}),
        ("user_id", str(uuid4())),
    ],
)
def test_invalid_experiment_request_rejected(
    client,
    owner,
    uploaded_dataset,
    field,
    value,
):

    payload = make_experiment_payload(
        dataset_id=uploaded_dataset["id"],
    )

    payload[field] = value

    response = client.post(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
        json=payload,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )


def test_experiment_creation_applies_configuration_defaults(
    client,
    owner,
    uploaded_dataset,
):

    configuration = {
        "data_preparation": {
            "feature_selection": {
                "target_column": "target",
            },
        },
    }

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
        configuration=configuration,
    )

    assert response.status_code == 201

    body = response.json()["configuration"]

    assert body["data_preparation"]["split"]["test_size"] == 0.2

    assert (
        body["data_preparation"]["split"]["random_state"]
        == 42
    )

    assert (
        body["data_preparation"]["preprocessing"]
        ["numerical_imputation"]
        == "median"
    )

    assert body["training"]["selection_metric"] == "f1_macro"

    assert body["training"]["cross_validation"]["n_splits"] == 5

    assert len(body["training"]["selected_models"]) == 5

    assert body["training"]["optimization"] == {
        "enabled": False,
        "n_trials": 15,
        "timeout_seconds": 60,
    }


def test_experiment_response_hides_internal_fields(
    experiment,
):

    assert set(experiment) == {
        "id",
        "dataset_id",
        "name",
        "description",
        "configuration",
        "created_at",
        "updated_at",
    }

# ============================================================
# Experiment retrieval and listing tests
# ============================================================


def test_retrieve_owned_experiment(
    client,
    owner,
    experiment,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
    )

    assert response.status_code == 200
    assert response.json() == experiment

    ExperimentResponse.model_validate(
        response.json()
    )

    assert_no_cache(response)


def test_retrieve_missing_experiment(
    client,
    owner,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{uuid4()}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


def test_retrieve_experiment_with_invalid_uuid(
    client,
    owner,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/invalid-uuid",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )


def test_empty_experiment_list(
    client,
    owner,
):

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.json() == {
        "experiments": [],
        "total": 0,
        "limit": 20,
        "offset": 0,
    }

    assert_no_cache(response)


def test_experiment_listing_and_pagination(
    client,
    owner,
    uploaded_dataset,
):

    created = []

    for index in range(3):

        response = create_experiment_request(
            client=client,
            headers=owner["headers"],
            dataset_id=uploaded_dataset["id"],
            name=f"Experiment {index}",
        )

        assert response.status_code == 201

        created.append(response.json())

    expected_ids = [
        item["id"]
        for item in sorted(
            created,
            key=lambda item: (
                item["created_at"],
                UUID(item["id"]),
            ),
            reverse=True,
        )
    ]

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
        params={
            "limit": 2,
            "offset": 0,
        },
    )

    assert response.status_code == 200

    body = response.json()

    ExperimentListResponse.model_validate(body)

    assert body["total"] == 3
    assert body["limit"] == 2
    assert body["offset"] == 0

    assert [
        item["id"]
        for item in body["experiments"]
    ] == expected_ids[:2]

    assert_no_cache(response)

    second_page = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
        params={
            "limit": 2,
            "offset": 2,
        },
    )

    assert second_page.status_code == 200

    second_body = second_page.json()

    assert second_body["total"] == 3

    assert [
        item["id"]
        for item in second_body["experiments"]
    ] == expected_ids[2:]


def test_experiment_listing_offset_beyond_total(
    client,
    owner,
    experiment,
):

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
        params={
            "limit": 10,
            "offset": 100,
        },
    )

    assert response.status_code == 200

    assert response.json() == {
        "experiments": [],
        "total": 1,
        "limit": 10,
        "offset": 100,
    }


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": -1},
        {"limit": 101},
        {"limit": "invalid"},
        {"limit": 1.5},
        {"offset": -1},
        {"offset": "invalid"},
        {"offset": 2_147_483_648},
    ],
)
def test_invalid_experiment_pagination_rejected(
    client,
    owner,
    params,
):

    response = client.get(
        EXPERIMENT_PREFIX,
        headers=owner["headers"],
        params=params,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# Experiment update tests
# ============================================================


def test_update_experiment_name(
    client,
    owner,
    experiment,
    db_session,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "name": "Updated Iris Experiment",
        },
    )

    assert response.status_code == 200

    body = response.json()

    assert body["id"] == experiment["id"]
    assert body["dataset_id"] == experiment["dataset_id"]
    assert body["name"] == "Updated Iris Experiment"

    assert body["description"] == experiment["description"]
    assert body["configuration"] == experiment["configuration"]
    assert body["created_at"] == experiment["created_at"]

    stored = db_session.get(
        Experiment,
        UUID(experiment["id"]),
    )

    db_session.refresh(stored)

    assert stored.name == "Updated Iris Experiment"

    assert_no_cache(response)


def test_update_experiment_description(
    client,
    owner,
    experiment,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "description": "Updated experiment description.",
        },
    )

    assert response.status_code == 200

    body = response.json()

    assert body["description"] == "Updated experiment description."
    assert body["name"] == experiment["name"]
    assert body["configuration"] == experiment["configuration"]


def test_clear_experiment_description(
    client,
    owner,
    experiment,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "description": None,
        },
    )

    assert response.status_code == 200

    assert response.json()["description"] is None


def test_replace_experiment_configuration(
    client,
    owner,
    experiment,
    db_session,
):

    new_configuration = make_configuration(
        selected_models=[
            "logistic_regression",
            "random_forest",
        ],
        selection_metric="accuracy",
    )

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "configuration": new_configuration,
        },
    )

    assert response.status_code == 200

    body = response.json()

    assert body["configuration"]["training"]["selected_models"] == [
        "logistic_regression",
        "random_forest",
    ]

    assert (
        body["configuration"]["training"]["selection_metric"]
        == "accuracy"
    )

    assert body["name"] == experiment["name"]
    assert body["dataset_id"] == experiment["dataset_id"]

    stored = db_session.get(
        Experiment,
        UUID(experiment["id"]),
    )

    db_session.refresh(stored)

    assert stored.configuration == body["configuration"]

    assert_no_cache(response)


def test_invalid_configuration_update_preserves_experiment(
    client,
    owner,
    experiment,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "name": "Should Not Be Saved",
            "configuration": make_configuration(
                target_column="missing_target",
            ),
        },
    )

    assert_error_response(
        response,
        400,
        "Target column does not exist in the dataset.",
    )

    retrieval = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
    )

    assert retrieval.status_code == 200

    assert retrieval.json() == experiment


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": None},
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 151},
        {"description": "x" * 2001},
        {"configuration": None},
        {"configuration": {}},
        {"dataset_id": str(uuid4())},
        {"user_id": str(uuid4())},
    ],
)
def test_invalid_experiment_update_request(
    client,
    owner,
    experiment,
    payload,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json=payload,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )


def test_update_missing_experiment(
    client,
    owner,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{uuid4()}",
        headers=owner["headers"],
        json={
            "name": "Updated Experiment",
        },
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


def test_experiment_update_preserves_training_run_snapshot(
    client,
    owner,
    experiment,
    successful_run,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "configuration": make_configuration(
                selected_models=["decision_tree"],
                selection_metric="accuracy",
            ),
        },
    )

    assert response.status_code == 200

    updated_configuration = response.json()["configuration"]

    retrieval = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"/runs/{successful_run['id']}",
        headers=owner["headers"],
    )

    assert retrieval.status_code == 200

    stored_run = retrieval.json()

    assert (
        stored_run["configuration_snapshot"]
        == successful_run["configuration_snapshot"]
    )

    assert (
        stored_run["configuration_snapshot"]
        != updated_configuration
    )

    assert (
        stored_run["evaluation_result"]
        == successful_run["evaluation_result"]
    )

    assert (
        stored_run["best_model_name"]
        == successful_run["best_model_name"]
    )


def test_experiment_can_be_updated_during_active_run(
    client,
    owner,
    experiment,
    active_run,
    db_session,
):

    response = client.patch(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
        json={
            "configuration": make_configuration(
                selected_models=["decision_tree"],
            ),
        },
    )

    assert response.status_code == 200

    stored_run = db_session.get(
        TrainingRun,
        active_run.run_id,
    )

    db_session.refresh(stored_run)

    assert stored_run.status == "running"

    assert (
        stored_run.configuration_snapshot
        == experiment["configuration"]
    )

    assert (
        stored_run.configuration_snapshot
        != response.json()["configuration"]
    )

# ============================================================
# Experiment deletion tests
# ============================================================


def test_delete_owned_experiment(
    client,
    owner,
    experiment,
    uploaded_dataset,
    db_session,
):

    experiment_id = UUID(experiment["id"])

    response = client.delete(
        f"{EXPERIMENT_PREFIX}/{experiment_id}",
        headers=owner["headers"],
    )

    assert response.status_code == 204
    assert response.content == b""

    assert_no_cache(response)

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is None

    assert db_session.get(
        Dataset,
        UUID(uploaded_dataset["id"]),
    ) is not None

    retrieval = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment_id}",
        headers=owner["headers"],
    )

    assert_error_response(
        retrieval,
        404,
        "Experiment not found.",
    )


def test_delete_missing_experiment(
    client,
    owner,
):

    response = client.delete(
        f"{EXPERIMENT_PREFIX}/{uuid4()}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


def test_delete_experiment_with_active_run_rejected(
    client,
    owner,
    experiment,
    active_run,
    db_session,
):

    response = client.delete(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        409,
        "Cannot delete an experiment with an active training run.",
    )

    assert db_session.get(
        Experiment,
        UUID(experiment["id"]),
    ) is not None

    stored_run = db_session.get(
        TrainingRun,
        active_run.run_id,
    )

    assert stored_run is not None
    assert stored_run.status == "running"



def test_delete_experiment_cascades_completed_training_runs(
    client,
    owner,
    experiment,
    successful_run,
    db_session,
    dataset_settings,
):
    experiment_id = UUID(experiment["id"])
    run_id = UUID(successful_run["id"])

    model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id == run_id
        )
    )

    assert model is not None

    delete_registered_model(
        db=db_session,
        user_id=owner["id"],
        model_id=model.id,
        settings=dataset_settings,
    )

    response = client.delete(
        f"{EXPERIMENT_PREFIX}/{experiment_id}",
        headers=owner["headers"],
    )

    assert response.status_code == 204
    assert response.content == b""

    count = db_session.scalar(
        select(func.count())
        .select_from(TrainingRun)
        .where(TrainingRun.id == run_id)
    )

    assert count == 0

    retrieval = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment_id}/runs/{run_id}",
        headers=owner["headers"],
    )

    assert_error_response(
        retrieval,
        404,
        "Experiment not found.",
    )

def test_delete_experiment_with_registered_model_rejected(
    client,
    owner,
    experiment,
    successful_run,
    db_session,
    dataset_settings,
):
    experiment_id = UUID(experiment["id"])
    run_id = UUID(successful_run["id"])

    model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id == run_id
        )
    )

    assert model is not None

    model_id = model.id

    artifact_path = (
        dataset_settings.model_storage_path
        / model.artifact_filename
    )

    assert artifact_path.is_file()

    response = client.delete(
        f"{EXPERIMENT_PREFIX}/{experiment_id}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        409,
        "Cannot delete an experiment containing registered models. "
        "Delete the registered models first.",
    )

    db_session.expire_all()

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is not None

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_run is not None
    assert stored_run.status == "succeeded"

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is not None

    assert artifact_path.is_file()



def test_dataset_deletion_blocked_until_experiment_removed(
    client,
    owner,
    experiment,
    uploaded_dataset,
):

    dataset_url = (
        f"{DATASET_PREFIX}/{uploaded_dataset['id']}"
    )

    response = client.delete(
        dataset_url,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        409,
        "Cannot delete a dataset referenced by existing experiments.",
    )

    experiment_deletion = client.delete(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}",
        headers=owner["headers"],
    )

    assert experiment_deletion.status_code == 204

    dataset_deletion = client.delete(
        dataset_url,
        headers=owner["headers"],
    )

    assert dataset_deletion.status_code == 204

# ============================================================
# Training execution and persistence tests
# ============================================================


def test_successful_automated_training(
    client,
    owner,
    experiment,
    uploaded_dataset,
    db_session,
):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert response.status_code == 201

    body = response.json()

    assert body["status"] == "succeeded"
    assert body["experiment_id"] == experiment["id"]

    assert body["dataset_checksum"] == (
        uploaded_dataset["sha256_checksum"]
    )

    assert body["configuration_snapshot"] == (
        experiment["configuration"]
    )

    assert body["error_message"] is None

    assert body["started_at"] is not None
    assert body["completed_at"] is not None

    assert body["best_model_name"] in (
        experiment["configuration"]
        ["training"]["selected_models"]
    )

    assert 0 <= body["best_cv_score"] <= 1

    selection = body["selection_result"]

    assert selection["selection_metric"] == "f1_macro"
    assert selection["n_splits"] == 5
    assert selection["successful_count"] == 5
    assert selection["failed_count"] == 0
    assert selection["skipped_count"] == 0

    assert len(selection["candidates"]) == 5
    assert len(selection["ranked_candidates"]) == 5

    assert selection["best_model_name"] == (
        body["best_model_name"]
    )

    evaluation = body["evaluation_result"]

    assert evaluation["sample_count"] == 30
    assert evaluation["class_count"] == 3

    for score in evaluation["metrics"].values():
        assert 0 <= score <= 1

    metadata = body["training_metadata"]

    assert metadata["train_size"] == 120
    assert metadata["test_size"] == 30
    assert metadata["total_size"] == 150
    assert metadata["feature_count"] == 4
    assert metadata["class_count"] == 3
    assert metadata["target_column"] == "target"

    stored = db_session.get(
        TrainingRun,
        UUID(body["id"]),
    )

    assert stored is not None
    assert stored.status == "succeeded"

    assert stored.best_model_name == body["best_model_name"]

    assert stored.best_cv_score == pytest.approx(
        body["best_cv_score"]
    )

    assert stored.configuration_snapshot == (
        body["configuration_snapshot"]
    )

    assert stored.evaluation_result == evaluation

    assert stored.training_metadata == metadata

    assert_no_cache(response)

def test_training_run_records_environment_metadata(
    successful_run,
):

    metadata = successful_run["environment_metadata"]

    required_keys = {
        "python",
        "scikit_learn",
        "optuna",
        "pandas",
        "numpy",
        "scipy",
        "joblib",
        "threadpoolctl",
        "platform",
        "architecture",
    }

    assert required_keys.issubset(metadata)

    assert all(
        isinstance(value, str) and value.strip()
        for value in metadata.values()
    )


def test_repeated_training_creates_independent_runs(
    client,
    owner,
    experiment,
    successful_run,
    db_session,
):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert response.status_code == 201

    second_run = response.json()

    assert second_run["status"] == "succeeded"

    assert second_run["id"] != successful_run["id"]

    assert second_run["configuration_snapshot"] == (
        successful_run["configuration_snapshot"]
    )

    assert second_run["dataset_checksum"] == (
        successful_run["dataset_checksum"]
    )

    assert second_run["best_model_name"] == (
        successful_run["best_model_name"]
    )

    assert second_run["best_cv_score"] == pytest.approx(
        successful_run["best_cv_score"]
    )

    assert second_run["evaluation_result"]["metrics"] == (
        pytest.approx(
            successful_run["evaluation_result"]["metrics"]
        )
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(TrainingRun)
        .where(
            TrainingRun.experiment_id
            == UUID(experiment["id"])
        )
    )

    assert count == 2

def test_unsuitable_dataset_creates_failed_training_run(
    client,
    owner,
    db_session,
):

    upload = upload_csv(
        client,
        owner["headers"],
        content=SINGLE_CLASS_CSV,
        filename="single_class.csv",
    )

    assert upload.status_code == 201

    creation = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=upload.json()["id"],
    )

    assert creation.status_code == 201

    experiment_id = creation.json()["id"]

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment_id,
    )

    assert response.status_code == 201

    body = response.json()

    assert body["status"] == "failed"

    assert body["error_message"] == (
        "Dataset or preprocessing configuration "
        "is unsuitable for classification."
    )

    assert body["best_model_name"] is None
    assert body["best_cv_score"] is None
    assert body["evaluation_result"] is None
    assert body["training_metadata"] is None

    assert body["started_at"] is not None
    assert body["completed_at"] is not None

    stored = db_session.get(
        TrainingRun,
        UUID(body["id"]),
    )

    assert stored is not None
    assert stored.status == "failed"
    assert stored.error_message == body["error_message"]

    assert_no_cache(response)

@pytest.mark.parametrize(
    "operation",
    ["missing", "modified"],
)
def test_training_rejects_unavailable_or_modified_dataset(
    client,
    owner,
    experiment,
    uploaded_dataset,
    db_session,
    dataset_settings,
    operation,
):

    dataset = db_session.get(
        Dataset,
        UUID(uploaded_dataset["id"]),
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.is_file()

    if operation == "missing":

        file_path.unlink()

    else:

        original = file_path.read_bytes()

        modified = bytearray(original)

        modified[-2] = (
            ord("1")
            if modified[-2] != ord("1")
            else ord("0")
        )

        file_path.write_bytes(modified)

        assert file_path.stat().st_size == len(original)

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert response.status_code == 201

    body = response.json()

    assert body["status"] == "failed"

    assert body["error_message"] == (
        "Dataset could not be loaded or "
        "failed integrity verification."
    )

    assert body["evaluation_result"] is None

    stored = db_session.get(
        TrainingRun,
        UUID(body["id"]),
    )

    assert stored.status == "failed"

def test_duplicate_active_training_run_rejected(
    client,
    owner,
    experiment,
    active_run,
    db_session,
):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert_error_response(
        response,
        409,
        "This experiment already has an active training run.",
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(TrainingRun)
        .where(
            TrainingRun.experiment_id
            == UUID(experiment["id"])
        )
    )

    assert count == 1

    stored = db_session.get(
        TrainingRun,
        active_run.run_id,
    )

    assert stored.status == "running"


def test_training_for_missing_experiment_rejected(
    client,
    owner,
):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=uuid4(),
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )


def test_training_with_invalid_experiment_uuid(
    client,
    owner,
):

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id="invalid-uuid",
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

# ============================================================
# Training history and detailed results tests
# ============================================================


def test_retrieve_successful_training_run_details(
    client,
    owner,
    experiment,
    successful_run,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"/runs/{successful_run['id']}",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.json() == successful_run

    assert_no_cache(response)


def test_retrieve_active_training_run_details(
    client,
    owner,
    experiment,
    active_run,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"/runs/{active_run.run_id}",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    assert body["status"] == "running"

    assert body["started_at"] is not None
    assert body["completed_at"] is None

    assert body["best_model_name"] is None
    assert body["best_cv_score"] is None

    assert body["selection_result"] is None
    assert body["evaluation_result"] is None
    assert body["training_metadata"] is None

    assert_no_cache(response)


def test_retrieve_missing_training_run(
    client,
    owner,
    experiment,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        f"/runs/{uuid4()}",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Training run not found.",
    )


def test_retrieve_training_run_with_invalid_uuid(
    client,
    owner,
    experiment,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
        "/runs/invalid-uuid",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

def test_empty_training_history(
    client,
    owner,
    experiment,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}/runs",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert response.json() == {
        "experiment_id": experiment["id"],
        "runs": [],
        "total": 0,
        "limit": 20,
        "offset": 0,
    }

    assert_no_cache(response)


def test_training_history_returns_summary_only(
    client,
    owner,
    experiment,
    successful_run,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}/runs",
        headers=owner["headers"],
    )

    assert response.status_code == 200

    body = response.json()

    TrainingRunListResponse.model_validate(body)

    assert body["total"] == 1
    assert len(body["runs"]) == 1

    summary = body["runs"][0]

    assert summary["id"] == successful_run["id"]
    assert summary["status"] == "succeeded"

    assert summary["best_model_name"] == (
        successful_run["best_model_name"]
    )

    assert set(summary) == {
        "id",
        "experiment_id",
        "status",
        "best_model_name",
        "best_cv_score",
        "error_message",
        "created_at",
        "started_at",
        "completed_at",
    }

    assert_no_cache(response)


def test_training_history_pagination(
    client,
    owner,
    experiment,
    successful_run,
    active_run,
):

    url = (
        f"{EXPERIMENT_PREFIX}/{experiment['id']}/runs"
    )

    first_page = client.get(
        url,
        headers=owner["headers"],
        params={"limit": 1, "offset": 0},
    )

    assert first_page.status_code == 200

    first = first_page.json()

    assert first["total"] == 2
    assert len(first["runs"]) == 1

    assert first["runs"][0]["id"] == str(active_run.run_id)

    assert first["runs"][0]["status"] == "running"

    second_page = client.get(
        url,
        headers=owner["headers"],
        params={"limit": 1, "offset": 1},
    )

    assert second_page.status_code == 200

    second = second_page.json()

    assert second["total"] == 2
    assert len(second["runs"]) == 1

    assert second["runs"][0]["id"] == successful_run["id"]

    assert second["runs"][0]["status"] == "succeeded"


def test_training_history_offset_beyond_total(
    client,
    owner,
    experiment,
    successful_run,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}/runs",
        headers=owner["headers"],
        params={
            "limit": 10,
            "offset": 100,
        },
    )

    assert response.status_code == 200

    assert response.json() == {
        "experiment_id": experiment["id"],
        "runs": [],
        "total": 1,
        "limit": 10,
        "offset": 100,
    }


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": -1},
        {"limit": 101},
        {"limit": "invalid"},
        {"limit": 1.5},
        {"offset": -1},
        {"offset": "invalid"},
        {"offset": 2_147_483_648},
    ],
)
def test_invalid_training_history_pagination(
    client,
    owner,
    experiment,
    params,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{experiment['id']}/runs",
        headers=owner["headers"],
        params=params,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )


def test_training_history_for_missing_experiment(
    client,
    owner,
):

    response = client.get(
        f"{EXPERIMENT_PREFIX}/{uuid4()}/runs",
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        404,
        "Experiment not found.",
    )

# ============================================================
# Error handling and persistence failure tests
# ============================================================


@pytest.mark.parametrize(
    "service_module,service_name,method,suffix",
    [
        (
            "experiment_service",
            "create_experiment",
            "POST",
            "",
        ),
        (
            "experiment_service",
            "list_experiments",
            "GET",
            "",
        ),
        (
            "experiment_service",
            "get_experiment",
            "GET",
            "/{experiment_id}",
        ),
        (
            "experiment_service",
            "update_experiment",
            "PATCH",
            "/{experiment_id}",
        ),
        (
            "experiment_service",
            "delete_experiment",
            "DELETE",
            "/{experiment_id}",
        ),
        (
            "training_run_service",
            "execute_training_run",
            "POST",
            "/{experiment_id}/runs",
        ),
        (
            "training_run_service",
            "list_training_runs",
            "GET",
            "/{experiment_id}/runs",
        ),
        (
            "training_run_service",
            "get_training_run",
            "GET",
            "/{experiment_id}/runs/{run_id}",
        ),
    ],
)
def test_database_errors_return_sanitized_response(
    client,
    owner,
    experiment,
    uploaded_dataset,
    monkeypatch,
    service_module,
    service_name,
    method,
    suffix,
):

    from app.routers import experiments as experiment_router

    sensitive_message = (
        "Internal database failure: "
        "sensitive connection information."
    )

    def raise_database_error(*args, **kwargs):
        raise SQLAlchemyError(sensitive_message)

    module = getattr(
        experiment_router,
        service_module,
    )

    monkeypatch.setattr(
        module,
        service_name,
        raise_database_error,
    )

    path = suffix.format(
        experiment_id=experiment["id"],
        run_id=uuid4(),
    )

    kwargs = {
        "headers": owner["headers"],
    }

    if method == "POST" and suffix == "":

        kwargs["json"] = make_experiment_payload(
            dataset_id=uploaded_dataset["id"],
        )

    elif method == "PATCH":

        kwargs["json"] = {
            "name": "Database Failure Test",
        }

    response = client.request(
        method,
        EXPERIMENT_PREFIX + path,
        **kwargs,
    )

    assert_error_response(
        response,
        500,
        "Experiment operation could not be completed.",
    )

    assert sensitive_message not in response.text

    assert "SQLAlchemyError" not in response.text

    assert "Traceback" not in response.text


def test_training_persistence_failure_returns_503(
    client,
    owner,
    experiment,
    monkeypatch,
):

    from app.routers import experiments as experiment_router

    sensitive_message = (
        "Internal training persistence failure."
    )

    def raise_persistence_error(*args, **kwargs):
        raise TrainingRunPersistenceError(
            sensitive_message
        )

    monkeypatch.setattr(
        experiment_router.training_run_service,
        "execute_training_run",
        raise_persistence_error,
    )

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert_error_response(
        response,
        503,
        (
            "Training run persistence could not be confirmed. "
            "Check training history before retrying."
        ),
    )

    assert sensitive_message not in response.text

    assert "TrainingRunPersistenceError" not in response.text

    assert "Traceback" not in response.text


def test_invalid_training_state_returns_sanitized_error(
    client,
    owner,
    experiment,
    monkeypatch,
):

    from app.routers import experiments as experiment_router

    from app.services.training_run import (
        InvalidTrainingRunStateError,
    )

    sensitive_message = (
        "Unexpected internal training state."
    )

    def raise_state_error(*args, **kwargs):
        raise InvalidTrainingRunStateError(
            sensitive_message
        )

    monkeypatch.setattr(
        experiment_router.training_run_service,
        "execute_training_run",
        raise_state_error,
    )

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment["id"],
    )

    assert_error_response(
        response,
        500,
        "Experiment operation could not be completed.",
    )

    assert sensitive_message not in response.text

    assert "Traceback" not in response.text


def test_api_recovers_after_temporary_service_failure(
    client,
    owner,
    experiment,
    monkeypatch,
):

    from app.routers import experiments as experiment_router

    def raise_database_error(*args, **kwargs):
        raise SQLAlchemyError(
            "Simulated temporary database failure."
        )

    url = (
        f"{EXPERIMENT_PREFIX}/{experiment['id']}"
    )

    with monkeypatch.context() as patch:

        patch.setattr(
            experiment_router.experiment_service,
            "get_experiment",
            raise_database_error,
        )

        failure = client.get(
            url,
            headers=owner["headers"],
        )

        assert_error_response(
            failure,
            500,
            "Experiment operation could not be completed.",
        )

    recovery = client.get(
        url,
        headers=owner["headers"],
    )

    assert recovery.status_code == 200

    assert recovery.json() == experiment

    assert_no_cache(recovery)


# ============================================================
# Hyperparameter optimization API contracts
# ============================================================


@pytest.mark.parametrize(
    "optimization",
    [
        {"enabled": "true"},
        {"enabled": 1},
        {"n_trials": 0},
        {"n_trials": 31},
        {"n_trials": 2.5},
        {"n_trials": "10"},
        {"n_trials": True},
        {"timeout_seconds": 9},
        {"timeout_seconds": 121},
        {"timeout_seconds": "60"},
        {"timeout_seconds": 60.5},
        {"unsupported_option": True},
        None,
    ],
)
def test_invalid_optimization_configuration_rejected(
    client,
    owner,
    uploaded_dataset,
    db_session,
    optimization,
):
    configuration = make_configuration()

    configuration["training"]["optimization"] = (
        optimization
    )

    response = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
        configuration=configuration,
    )

    assert_error_response(
        response,
        422,
        "Invalid request data.",
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(Experiment)
        .where(
            Experiment.dataset_id
            == UUID(uploaded_dataset["id"])
        )
    )

    assert count == 0


def test_historical_experiment_supports_new_training_run(
    client,
    owner,
    uploaded_dataset,
    db_session,
):
    from copy import deepcopy

    configuration = make_configuration(
        selected_models=["logistic_regression"],
    )

    creation = create_experiment_request(
        client=client,
        headers=owner["headers"],
        dataset_id=uploaded_dataset["id"],
        configuration=configuration,
    )

    assert creation.status_code == 201

    experiment_id = UUID(
        creation.json()["id"]
    )

    stored_experiment = db_session.get(
        Experiment,
        experiment_id,
    )

    assert stored_experiment is not None

    historical_configuration = deepcopy(
        stored_experiment.configuration
    )

    historical_configuration["training"].pop(
        "optimization"
    )

    stored_experiment.configuration = (
        historical_configuration
    )

    db_session.commit()
    db_session.expire_all()

    stored_experiment = db_session.get(
        Experiment,
        experiment_id,
    )

    assert "optimization" not in (
        stored_experiment.configuration["training"]
    )

    response = execute_training_request(
        client=client,
        headers=owner["headers"],
        experiment_id=experiment_id,
    )

    assert response.status_code == 201

    body = response.json()

    assert body["status"] == "succeeded"

    assert body["configuration_snapshot"]["training"][
        "optimization"
    ] == {
        "enabled": False,
        "n_trials": 15,
        "timeout_seconds": 60,
    }

    assert (
        body["selection_result"]["optimization_results"]
        == []
    )

    assert body["best_model_name"] == (
        "logistic_regression"
    )

    assert (
        body["training_metadata"]["best_model_hyperparameters"]
        == body["configuration_snapshot"]["training"]
        ["hyperparameters"]["logistic_regression"]
    )

    db_session.expire_all()

    stored_run = db_session.get(
        TrainingRun,
        UUID(body["id"]),
    )

    assert stored_run.configuration_snapshot == (
        body["configuration_snapshot"]
    )

    stored_experiment = db_session.get(
        Experiment,
        experiment_id,
    )

    assert stored_experiment.configuration == (
        historical_configuration
    )

    assert_no_cache(response)
