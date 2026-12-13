
import json

from copy import deepcopy
from datetime import datetime, timezone, timedelta
from uuid import uuid4

import pytest

from pydantic import ValidationError

from app.schemas.experiment import (
    ExperimentCreateRequest,
    ExperimentUpdateRequest,
    ExperimentResponse,
    ExperimentListResponse,
)


# ============================================================
# Fixtures
# ============================================================


@pytest.fixture
def configuration():
    return {
        "data_preparation": {
            "feature_selection": {
                "target_column": "target",
            },
        },
    }


@pytest.fixture
def create_payload(configuration):
    return {
        "dataset_id": uuid4(),
        "name": "Classification Experiment",
        "description": "Automated classification test",
        "configuration": configuration,
    }


@pytest.fixture
def response_payload(create_payload):
    now = datetime.now(timezone.utc)

    return {
        "id": uuid4(),
        **deepcopy(create_payload),
        "created_at": now,
        "updated_at": now,
    }


@pytest.fixture
def experiment_response(response_payload):
    return ExperimentResponse.model_validate(
        response_payload
    )


# ============================================================
# Experiment creation tests
# ============================================================


def test_create_experiment(create_payload):
    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert request.name == create_payload["name"]
    assert request.dataset_id == create_payload["dataset_id"]


def test_name_normalization(create_payload):
    create_payload["name"] = "  My Experiment  "

    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert request.name == "My Experiment"


def test_description_normalization(create_payload):
    create_payload["description"] = "  Test description  "

    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert request.description == "Test description"


def test_default_training_configuration(create_payload):
    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert len(
        request.configuration.training.selected_models
    ) == 5

    assert (
        request.configuration.training.selection_metric
        == "f1_macro"
    )


def test_optional_description(create_payload):
    create_payload.pop("description")

    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert request.description is None


def test_explicit_null_description(create_payload):
    create_payload["description"] = None

    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert request.description is None


@pytest.mark.parametrize(
    "name",
    ["", " ", "   ", "x" * 151, None, 123],
)
def test_reject_invalid_name(create_payload, name):
    create_payload["name"] = name

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


@pytest.mark.parametrize(
    "description",
    ["x" * 2001, 123, [], {}],
)
def test_reject_invalid_description(
    create_payload,
    description,
):
    create_payload["description"] = description

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


@pytest.mark.parametrize(
    "dataset_id",
    ["invalid", "", None, 123],
)
def test_reject_invalid_dataset_id(
    create_payload,
    dataset_id,
):
    create_payload["dataset_id"] = dataset_id

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


@pytest.mark.parametrize(
    "field",
    ["dataset_id", "name", "configuration"],
)
def test_reject_missing_required_field(
    create_payload,
    field,
):
    create_payload.pop(field)

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


@pytest.mark.parametrize(
    "field",
    ["id", "user_id", "status", "created_at"],
)
def test_reject_unexpected_creation_fields(
    create_payload,
    field,
):
    create_payload[field] = "unexpected"

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


@pytest.mark.parametrize(
    "configuration",
    [None, {}, [], "invalid"],
)
def test_reject_invalid_configuration(
    create_payload,
    configuration,
):
    create_payload["configuration"] = configuration

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


def test_reject_invalid_nested_configuration(
    create_payload,
):
    create_payload["configuration"]["training"] = {
        "selected_models": ["unsupported_model"],
    }

    with pytest.raises(ValidationError):
        ExperimentCreateRequest.model_validate(
            create_payload
        )


def test_accept_maximum_field_lengths(create_payload):
    create_payload["name"] = "x" * 150
    create_payload["description"] = "x" * 2000

    request = ExperimentCreateRequest.model_validate(
        create_payload
    )

    assert len(request.name) == 150
    assert len(request.description) == 2000


# ============================================================
# Partial update tests
# ============================================================


def test_update_name():
    request = ExperimentUpdateRequest(
        name="Updated Experiment"
    )

    assert request.model_dump(
        exclude_unset=True
    ) == {
        "name": "Updated Experiment",
    }


def test_update_description():
    request = ExperimentUpdateRequest(
        description="Updated description"
    )

    assert request.model_dump(
        exclude_unset=True
    ) == {
        "description": "Updated description",
    }


def test_remove_description():
    request = ExperimentUpdateRequest(
        description=None
    )

    assert request.model_dump(
        exclude_unset=True
    ) == {
        "description": None,
    }


def test_update_configuration(configuration):
    configuration["training"] = {
        "selection_metric": "accuracy",
    }

    request = ExperimentUpdateRequest(
        configuration=configuration
    )

    assert (
        request.configuration.training.selection_metric
        == "accuracy"
    )

    assert set(
        request.model_dump(exclude_unset=True)
    ) == {"configuration"}


def test_update_multiple_fields(configuration):
    request = ExperimentUpdateRequest(
        name="Updated Experiment",
        description="Updated description",
        configuration=configuration,
    )

    assert request.model_fields_set == {
        "name",
        "description",
        "configuration",
    }


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": None},
        {"configuration": None},
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 151},
        {"description": "x" * 2001},
        {"configuration": {}},
        {"dataset_id": str(uuid4())},
        {"user_id": str(uuid4())},
        {"id": str(uuid4())},
        {"status": "succeeded"},
    ],
)
def test_reject_invalid_updates(payload):
    with pytest.raises(ValidationError):
        ExperimentUpdateRequest.model_validate(
            payload
        )


# ============================================================
# Experiment response tests
# ============================================================


def test_experiment_response(
    experiment_response,
    response_payload,
):
    assert (
        experiment_response.id
        == response_payload["id"]
    )

    assert (
        experiment_response.dataset_id
        == response_payload["dataset_id"]
    )


def test_response_json_serialization(
    experiment_response,
):
    serialized = experiment_response.model_dump(
        mode="json"
    )

    encoded = json.dumps(
        serialized,
        allow_nan=False,
    )

    assert isinstance(encoded, str)


def test_response_json_roundtrip(
    experiment_response,
):
    restored = ExperimentResponse.model_validate_json(
        experiment_response.model_dump_json()
    )

    assert restored == experiment_response


def test_response_from_attributes(response_payload):
    class ExperimentObject:
        pass

    instance = ExperimentObject()

    for field, value in response_payload.items():
        setattr(instance, field, value)

    response = ExperimentResponse.model_validate(
        instance
    )

    assert response.id == response_payload["id"]


@pytest.mark.parametrize(
    "field",
    ["created_at", "updated_at"],
)
def test_reject_naive_timestamps(
    response_payload,
    field,
):
    response_payload[field] = datetime.now()

    with pytest.raises(ValidationError):
        ExperimentResponse.model_validate(
            response_payload
        )


def test_reject_invalid_timestamp_order(
    response_payload,
):
    response_payload["updated_at"] = (
        response_payload["created_at"]
        - timedelta(seconds=1)
    )

    with pytest.raises(ValidationError):
        ExperimentResponse.model_validate(
            response_payload
        )


def test_accept_later_update_timestamp(
    response_payload,
):
    response_payload["updated_at"] = (
        response_payload["created_at"]
        + timedelta(seconds=1)
    )

    response = ExperimentResponse.model_validate(
        response_payload
    )

    assert response.updated_at > response.created_at


# ============================================================
# Pagination tests
# ============================================================


def test_experiment_list(experiment_response):
    response = ExperimentListResponse(
        experiments=[experiment_response],
        total=1,
        limit=20,
        offset=0,
    )

    assert len(response.experiments) == 1
    assert response.total == 1


def test_empty_experiment_list():
    response = ExperimentListResponse(
        experiments=[],
        total=0,
        limit=20,
        offset=0,
    )

    assert response.experiments == []


def test_offset_beyond_total():
    response = ExperimentListResponse(
        experiments=[],
        total=5,
        limit=20,
        offset=10,
    )

    assert response.experiments == []


@pytest.mark.parametrize(
    "field,value",
    [
        ("total", -1),
        ("limit", 0),
        ("limit", 101),
        ("offset", -1),
        ("total", 0),
        ("offset", 1),
    ],
)
def test_reject_invalid_pagination(
    experiment_response,
    field,
    value,
):
    payload = {
        "experiments": [experiment_response],
        "total": 1,
        "limit": 20,
        "offset": 0,
    }

    payload[field] = value

    with pytest.raises(ValidationError):
        ExperimentListResponse.model_validate(
            payload
        )


def test_reject_duplicate_experiments(
    experiment_response,
):
    with pytest.raises(ValidationError):
        ExperimentListResponse(
            experiments=[
                experiment_response,
                experiment_response,
            ],
            total=2,
            limit=20,
            offset=0,
        )


def test_reject_records_exceeding_limit(
    experiment_response,
):
    second = experiment_response.model_copy(
        update={"id": uuid4()}
    )

    with pytest.raises(ValidationError):
        ExperimentListResponse(
            experiments=[
                experiment_response,
                second,
            ],
            total=2,
            limit=1,
            offset=0,
        )


def test_reject_records_exceeding_available_total(
    experiment_response,
):
    second = experiment_response.model_copy(
        update={"id": uuid4()}
    )

    with pytest.raises(ValidationError):
        ExperimentListResponse(
            experiments=[
                experiment_response,
                second,
            ],
            total=5,
            limit=20,
            offset=4,
        )
