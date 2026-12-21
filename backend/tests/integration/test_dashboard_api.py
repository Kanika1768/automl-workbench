
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.models import (
    Dataset,
    Experiment,
    TrainingRun,
    RegisteredModel,
)

from app.schemas.dashboard import DashboardSummaryResponse
from app.services import dashboard as dashboard_service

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
    assert_no_cache,
    assert_error_response,
)


pytestmark = pytest.mark.integration

DASHBOARD_URL = "/api/v1/dashboard/summary"


# ============================================================
# Shared helpers
# ============================================================


def get_summary(client, account):
    response = client.get(
        DASHBOARD_URL,
        headers=account["headers"],
    )

    assert response.status_code == 200, response.text

    assert_no_cache(response)

    return DashboardSummaryResponse.model_validate(
        response.json()
    )


def assert_empty_summary(summary):
    assert summary.statistics.model_dump() == {
        "total_datasets": 0,
        "total_experiments": 0,
        "total_training_runs": 0,
        "total_registered_models": 0,
    }

    assert summary.training_run_counts.model_dump() == {
        "pending": 0,
        "running": 0,
        "succeeded": 0,
        "failed": 0,
    }

    assert summary.recent_datasets == []
    assert summary.recent_experiments == []
    assert summary.recent_models == []


def get_experiment_record(db_session, experiment):
    return db_session.get(
        Experiment,
        UUID(str(experiment["id"])),
    )


def add_experiment(
    db_session,
    source,
    name,
    created_at,
):
    record = Experiment(
        dataset_id=source.dataset_id,
        name=name,
        configuration=source.configuration,
        created_at=created_at,
    )

    db_session.add(record)
    db_session.flush()

    return record


def add_training_run(
    db_session,
    experiment_record,
    dataset_record,
    run_status,
    created_at,
):
    run = TrainingRun(
        experiment_id=experiment_record.id,
        status=run_status,
        configuration_snapshot=(
            experiment_record.configuration
        ),
        dataset_checksum=(
            dataset_record.sha256_checksum
        ),
        environment_metadata={
            "test": "dashboard"
        },
        created_at=created_at,
    )

    if run_status == "running":
        run.started_at = created_at

    elif run_status == "failed":
        run.started_at = created_at
        run.completed_at = (
            created_at + timedelta(seconds=1)
        )
        run.error_message = "Test training failure."

    db_session.add(run)
    db_session.flush()

    return run


# ============================================================
# Authentication
# ============================================================


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
    ],
)
def test_dashboard_requires_authentication(
    client,
    headers,
):
    response = client.get(
        DASHBOARD_URL,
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


# ============================================================
# Empty and populated workspaces
# ============================================================


def test_empty_workspace(client, owner):
    summary = get_summary(client, owner)

    assert_empty_summary(summary)


def test_workspace_with_uploaded_dataset(
    client,
    owner,
    uploaded_dataset,
):
    summary = get_summary(client, owner)

    assert summary.statistics.total_datasets == 1
    assert summary.statistics.total_experiments == 0
    assert summary.statistics.total_training_runs == 0
    assert summary.statistics.total_registered_models == 0

    assert len(summary.recent_datasets) == 1

    dataset = summary.recent_datasets[0]

    assert str(dataset.id) == uploaded_dataset["id"]
    assert dataset.name == uploaded_dataset["name"]

    assert (
        dataset.row_count
        == uploaded_dataset["row_count"]
    )

    assert (
        dataset.column_count
        == uploaded_dataset["column_count"]
    )

    assert summary.recent_experiments == []
    assert summary.recent_models == []


def test_experiment_without_training_runs(
    client,
    owner,
    experiment,
):
    summary = get_summary(client, owner)

    assert summary.statistics.total_experiments == 1
    assert summary.statistics.total_training_runs == 0

    recent = summary.recent_experiments[0]

    assert str(recent.id) == experiment["id"]
    assert recent.status == "not_started"
    assert recent.latest_run_id is None


def test_successful_training_workspace(
    client,
    owner,
    experiment,
    successful_run,
):
    summary = get_summary(client, owner)

    assert summary.statistics.model_dump() == {
        "total_datasets": 1,
        "total_experiments": 1,
        "total_training_runs": 1,
        "total_registered_models": 1,
    }

    assert summary.training_run_counts.model_dump() == {
        "pending": 0,
        "running": 0,
        "succeeded": 1,
        "failed": 0,
    }

    recent_experiment = summary.recent_experiments[0]

    assert recent_experiment.status == "succeeded"

    assert (
        str(recent_experiment.latest_run_id)
        == successful_run["id"]
    )

    model = summary.recent_models[0]

    assert (
        str(model.experiment_id)
        == experiment["id"]
    )

    assert (
        str(model.training_run_id)
        == successful_run["id"]
    )

    assert (
        model.model_name
        == successful_run["best_model_name"]
    )

    assert model.best_cv_score == pytest.approx(
        successful_run["best_cv_score"]
    )

    assert model.version == 1


# ============================================================
# Ownership isolation
# ============================================================


def test_other_user_cannot_see_owned_resources(
    client,
    other_user,
    successful_run,
):
    summary = get_summary(client, other_user)

    assert_empty_summary(summary)


def test_dashboard_excludes_foreign_resources(
    client,
    owner,
    other_user,
    successful_run,
    foreign_experiment,
):
    owner_summary = get_summary(client, owner)
    foreign_summary = get_summary(client, other_user)

    assert owner_summary.statistics.total_datasets == 1
    assert owner_summary.statistics.total_experiments == 1
    assert owner_summary.statistics.total_training_runs == 1
    assert owner_summary.statistics.total_registered_models == 1

    assert foreign_summary.statistics.total_datasets == 1
    assert foreign_summary.statistics.total_experiments == 1
    assert foreign_summary.statistics.total_training_runs == 0
    assert foreign_summary.statistics.total_registered_models == 0

    assert (
        str(foreign_summary.recent_experiments[0].id)
        == foreign_experiment["id"]
    )

    assert (
        owner_summary.recent_datasets[0].id
        != foreign_summary.recent_datasets[0].id
    )

    assert foreign_summary.recent_models == []


# ============================================================
# Training run lifecycle
# ============================================================


def test_training_status_aggregation(
    client,
    db_session,
    owner,
    experiment,
    successful_run,
):
    source = get_experiment_record(
        db_session,
        experiment,
    )

    dataset = db_session.get(
        Dataset,
        source.dataset_id,
    )

    now = datetime.now(timezone.utc)

    expected_runs = {}

    for index, run_status in enumerate(
        ["pending", "running", "failed"]
    ):
        record = add_experiment(
            db_session,
            source,
            name=f"Dashboard {run_status}",
            created_at=now + timedelta(seconds=index),
        )

        run = add_training_run(
            db_session,
            record,
            dataset,
            run_status,
            created_at=now + timedelta(seconds=index),
        )

        expected_runs[record.id] = (
            run_status,
            run.id,
        )

    db_session.commit()

    summary = get_summary(client, owner)

    assert summary.statistics.total_experiments == 4
    assert summary.statistics.total_training_runs == 4
    assert summary.statistics.total_registered_models == 1

    assert summary.training_run_counts.model_dump() == {
        "pending": 1,
        "running": 1,
        "succeeded": 1,
        "failed": 1,
    }

    recent = {
        item.id: item
        for item in summary.recent_experiments
    }

    for experiment_id, expected in expected_runs.items():
        expected_status, expected_run_id = expected

        assert (
            recent[experiment_id].status
            == expected_status
        )

        assert (
            recent[experiment_id].latest_run_id
            == expected_run_id
        )


def test_experiment_status_uses_latest_run(
    client,
    db_session,
    owner,
    experiment,
    successful_run,
):
    record = get_experiment_record(
        db_session,
        experiment,
    )

    dataset = db_session.get(
        Dataset,
        record.dataset_id,
    )

    previous_run = db_session.get(
        TrainingRun,
        UUID(successful_run["id"]),
    )

    latest_run = add_training_run(
        db_session,
        record,
        dataset,
        "failed",
        created_at=(
            previous_run.created_at
            + timedelta(minutes=1)
        ),
    )

    db_session.commit()

    summary = get_summary(client, owner)

    recent = summary.recent_experiments[0]

    assert recent.status == "failed"
    assert recent.latest_run_id == latest_run.id

    assert summary.statistics.total_training_runs == 2

    assert summary.training_run_counts.succeeded == 1
    assert summary.training_run_counts.failed == 1

    # A failed later run must not remove the
    # previously registered successful model.
    assert summary.statistics.total_registered_models == 1


# ============================================================
# Recent resource limits and ordering
# ============================================================


def test_recent_dataset_limit_and_order(
    client,
    db_session,
    owner,
    uploaded_dataset,
):
    source = db_session.get(
        Dataset,
        UUID(uploaded_dataset["id"]),
    )

    expected_ids = []

    for index in range(7):
        record = Dataset(
            user_id=source.user_id,
            name=f"Dashboard dataset {index}",
            original_filename=source.original_filename,
            storage_filename=f"{uuid4().hex}.csv",
            file_size_bytes=source.file_size_bytes,
            row_count=source.row_count,
            column_count=source.column_count,
            column_names=source.column_names,
            column_types=source.column_types,
            sha256_checksum=source.sha256_checksum,
            created_at=(
                source.created_at
                + timedelta(minutes=index + 1)
            ),
        )

        db_session.add(record)
        db_session.flush()

        expected_ids.append(record.id)

    db_session.commit()

    summary = get_summary(client, owner)

    assert summary.statistics.total_datasets == 8

    assert len(summary.recent_datasets) == 5

    assert [
        item.id
        for item in summary.recent_datasets
    ] == list(reversed(expected_ids))[:5]


def test_recent_experiment_limit_and_order(
    client,
    db_session,
    owner,
    experiment,
):
    source = get_experiment_record(
        db_session,
        experiment,
    )

    expected_ids = []

    for index in range(7):
        record = add_experiment(
            db_session,
            source,
            name=f"Dashboard experiment {index}",
            created_at=(
                source.created_at
                + timedelta(minutes=index + 1)
            ),
        )

        expected_ids.append(record.id)

    db_session.commit()

    summary = get_summary(client, owner)

    assert summary.statistics.total_experiments == 8

    assert len(summary.recent_experiments) == 5

    assert [
        item.id
        for item in summary.recent_experiments
    ] == list(reversed(expected_ids))[:5]


def test_recent_model_limit_and_order(
    client,
    db_session,
    owner,
    successful_run,
):
    source_run = db_session.get(
        TrainingRun,
        UUID(successful_run["id"]),
    )

    source_model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == source_run.id
        )
    )

    assert source_model is not None

    expected_ids = []

    for index in range(7):
        created_at = (
            source_model.created_at
            + timedelta(minutes=index + 1)
        )

        run = TrainingRun(
            experiment_id=source_run.experiment_id,
            status="succeeded",
            configuration_snapshot=(
                source_run.configuration_snapshot
            ),
            dataset_checksum=source_run.dataset_checksum,
            environment_metadata=(
                source_run.environment_metadata
            ),
            best_model_name=source_run.best_model_name,
            best_cv_score=source_run.best_cv_score,
            selection_result=source_run.selection_result,
            evaluation_result=source_run.evaluation_result,
            training_metadata=source_run.training_metadata,
            created_at=created_at,
            started_at=created_at,
            completed_at=created_at,
        )

        db_session.add(run)
        db_session.flush()

        model = RegisteredModel(
            training_run_id=run.id,
            experiment_id=run.experiment_id,
            version=source_model.version + index + 1,
            artifact_filename=f"{uuid4().hex}.joblib",
            artifact_size_bytes=(
                source_model.artifact_size_bytes
            ),
            artifact_checksum=(
                source_model.artifact_checksum
            ),
            class_labels=source_model.class_labels,
            serialization_format="joblib",
            created_at=created_at,
        )

        db_session.add(model)
        db_session.flush()

        expected_ids.append(model.id)

    experiment_record = db_session.get(
        Experiment,
        source_run.experiment_id,
    )

    experiment_record.last_model_version = (
        source_model.version + 7
    )

    db_session.commit()

    summary = get_summary(client, owner)

    assert summary.statistics.total_registered_models == 8
    assert summary.statistics.total_training_runs == 8

    assert len(summary.recent_models) == 5

    assert [
        item.id
        for item in summary.recent_models
    ] == list(reversed(expected_ids))[:5]


# ============================================================
# Historical model metadata
# ============================================================


def test_model_uses_historical_selection_metric(
    client,
    db_session,
    owner,
    experiment,
    successful_run,
):
    record = get_experiment_record(
        db_session,
        experiment,
    )

    run = db_session.get(
        TrainingRun,
        UUID(successful_run["id"]),
    )

    original_metric = (
        run.configuration_snapshot["training"][
            "selection_metric"
        ]
    )

    replacement_metric = (
        "accuracy"
        if original_metric != "accuracy"
        else "f1_macro"
    )

    record.configuration = {
        **record.configuration,
        "training": {
            **record.configuration["training"],
            "selection_metric": replacement_metric,
        },
    }

    db_session.commit()

    summary = get_summary(client, owner)

    assert (
        summary.recent_models[0].selection_metric
        == original_metric
    )


# ============================================================
# Response privacy and error handling
# ============================================================


def test_dashboard_does_not_expose_private_metadata(
    client,
    owner,
    successful_run,
):
    response = client.get(
        DASHBOARD_URL,
        headers=owner["headers"],
    )

    assert response.status_code == 200

    assert_no_cache(response)

    payload = response.json()

    assert set(payload) == {
        "statistics",
        "training_run_counts",
        "recent_datasets",
        "recent_experiments",
        "recent_models",
    }

    assert set(payload["recent_datasets"][0]) == {
        "id",
        "name",
        "row_count",
        "column_count",
        "file_size_bytes",
        "created_at",
    }

    assert set(payload["recent_experiments"][0]) == {
        "id",
        "name",
        "dataset_id",
        "dataset_name",
        "status",
        "latest_run_id",
        "created_at",
    }

    assert set(payload["recent_models"][0]) == {
        "id",
        "experiment_id",
        "experiment_name",
        "training_run_id",
        "model_name",
        "selection_metric",
        "version",
        "best_cv_score",
        "created_at",
    }


def test_dashboard_database_failure_is_sanitized(
    client,
    owner,
    monkeypatch,
):
    def fail_summary(*args, **kwargs):
        raise SQLAlchemyError(
            "Private internal database error."
        )

    monkeypatch.setattr(
        dashboard_service,
        "get_dashboard_summary",
        fail_summary,
    )

    response = client.get(
        DASHBOARD_URL,
        headers=owner["headers"],
    )

    assert_error_response(
        response,
        500,
        "Dashboard summary could not be retrieved.",
    )

    assert (
        "Private internal database error"
        not in response.text
    )
