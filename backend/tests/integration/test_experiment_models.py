
import uuid
from copy import deepcopy
from datetime import datetime, timedelta, timezone

import pytest

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.models import Dataset, Experiment, TrainingRun, User
from app.schemas.training import ExperimentConfig


pytestmark = pytest.mark.integration


# ============================================================
# Test fixtures
# ============================================================


@pytest.fixture
def experiment_config():
    config = ExperimentConfig.model_validate(
        {
            "data_preparation": {
                "feature_selection": {
                    "target_column": "target",
                },
            },
        }
    )

    return config.model_dump(mode="json")


@pytest.fixture
def owner(db_session):
    user = User(
        full_name="Experiment Test User",
        email=f"{uuid.uuid4().hex}@example.com",
        hashed_password="test-only-password-hash",
        is_active=True,
    )

    db_session.add(user)
    db_session.flush()

    return user


@pytest.fixture
def dataset(db_session, owner):
    dataset = Dataset(
        user_id=owner.id,
        name="Training Dataset",
        original_filename="training.csv",
        storage_filename=f"{uuid.uuid4().hex}.csv",
        file_size_bytes=1024,
        row_count=100,
        column_count=3,
        column_names=["age", "income", "target"],
        column_types={
            "age": "int64",
            "income": "float64",
            "target": "int64",
        },
        sha256_checksum="a" * 64,
    )

    db_session.add(dataset)
    db_session.flush()

    return dataset


@pytest.fixture
def experiment(db_session, dataset, experiment_config):
    experiment = Experiment(
        dataset_id=dataset.id,
        name="Classification Experiment",
        description="Automated classification test.",
        configuration=deepcopy(experiment_config),
    )

    db_session.add(experiment)
    db_session.flush()

    return experiment


@pytest.fixture
def make_run(db_session, experiment, dataset):
    def factory(**overrides):
        values = {
            "experiment_id": experiment.id,
            "configuration_snapshot": deepcopy(
                experiment.configuration
            ),
            "dataset_checksum": dataset.sha256_checksum,
            "environment_metadata": {
                "python": "3.11",
                "scikit_learn": "test-version",
            },
        }

        values.update(overrides)

        run = TrainingRun(**values)

        db_session.add(run)
        db_session.flush()

        return run

    return factory


# ============================================================
# Test helpers
# ============================================================


def assert_constraint_violation(
    db_session,
    constraint_name,
    operation,
):
    with pytest.raises(IntegrityError) as error:
        with db_session.begin_nested():
            operation()

    assert (
        error.value.orig.diag.constraint_name
        == constraint_name
    )


def successful_run_values():
    now = datetime.now(timezone.utc)

    return {
        "status": "succeeded",
        "created_at": now - timedelta(seconds=10),
        "started_at": now - timedelta(seconds=5),
        "completed_at": now,
        "best_model_name": "random_forest",
        "best_cv_score": 0.95,
        "selection_result": {
            "selection_metric": "f1_macro",
            "best_model_name": "random_forest",
        },
        "evaluation_result": {
            "metrics": {
                "accuracy": 0.96,
                "f1_macro": 0.95,
            },
        },
        "training_metadata": {
            "train_size": 80,
            "test_size": 20,
        },
    }


# ============================================================
# Experiment persistence
# ============================================================


def test_experiment_creation(
    db_session,
    experiment,
    dataset,
):
    experiment_id = experiment.id

    db_session.expire_all()

    stored = db_session.get(
        Experiment,
        experiment_id,
    )

    assert stored is not None
    assert isinstance(stored.id, uuid.UUID)
    assert stored.dataset_id == dataset.id
    assert stored.name == "Classification Experiment"


def test_experiment_configuration_roundtrip(
    db_session,
    experiment,
    experiment_config,
):
    db_session.refresh(experiment)

    assert experiment.configuration == experiment_config

    validated = ExperimentConfig.model_validate(
        experiment.configuration
    )

    assert (
        validated.model_dump(mode="json")
        == experiment_config
    )


def test_experiment_default_timestamps(
    db_session,
    experiment,
):
    db_session.refresh(experiment)

    assert experiment.created_at is not None
    assert experiment.updated_at is not None
    assert experiment.created_at.tzinfo is not None
    assert experiment.updated_at.tzinfo is not None
    assert experiment.updated_at >= experiment.created_at


def test_experiment_nullable_description(
    db_session,
    experiment,
):
    experiment.description = None

    db_session.flush()
    db_session.refresh(experiment)

    assert experiment.description is None


def test_experiment_configuration_update(
    db_session,
    experiment,
):
    configuration = deepcopy(experiment.configuration)

    configuration["training"]["selection_metric"] = (
        "accuracy"
    )

    experiment.configuration = configuration

    db_session.flush()
    db_session.refresh(experiment)

    assert (
        experiment.configuration["training"][
            "selection_metric"
        ]
        == "accuracy"
    )


# ============================================================
# Experiment database constraints
# ============================================================


@pytest.mark.parametrize(
    "name",
    ["", " ", "     "],
)
def test_reject_empty_experiment_name(
    db_session,
    experiment,
    name,
):
    def operation():
        experiment.name = name
        db_session.flush()

    assert_constraint_violation(
        db_session,
        "ck_experiments_nonempty_name",
        operation,
    )


def test_reject_long_experiment_description(
    db_session,
    experiment,
):
    def operation():
        experiment.description = "x" * 2001
        db_session.flush()

    assert_constraint_violation(
        db_session,
        "ck_experiments_description_length",
        operation,
    )


@pytest.mark.parametrize(
    "configuration",
    [[], "invalid", 123, None],
)
def test_reject_invalid_experiment_configuration(
    db_session,
    experiment,
    configuration,
):
    def operation():
        experiment.configuration = configuration
        db_session.flush()

    assert_constraint_violation(
        db_session,
        "ck_experiments_configuration_object",
        operation,
    )


def test_reject_nonexistent_dataset(
    db_session,
    experiment,
):
    def operation():
        experiment.dataset_id = uuid.uuid4()
        db_session.flush()

    assert_constraint_violation(
        db_session,
        "experiments_dataset_id_fkey",
        operation,
    )


# ============================================================
# Training run persistence and lifecycle
# ============================================================


def test_training_run_defaults(
    db_session,
    make_run,
):
    run = make_run()

    db_session.refresh(run)

    assert isinstance(run.id, uuid.UUID)
    assert run.status == "pending"
    assert run.created_at.tzinfo is not None
    assert run.started_at is None
    assert run.completed_at is None
    assert run.best_model_name is None
    assert run.best_cv_score is None
    assert run.selection_result is None
    assert run.evaluation_result is None
    assert run.training_metadata is None
    assert run.error_message is None


def test_training_run_configuration_snapshot(
    db_session,
    make_run,
    experiment,
):
    run = make_run()

    original_configuration = deepcopy(
        run.configuration_snapshot
    )

    updated_configuration = deepcopy(
        experiment.configuration
    )

    updated_configuration["training"][
        "selection_metric"
    ] = "accuracy"

    experiment.configuration = updated_configuration

    db_session.flush()
    db_session.refresh(run)

    assert (
        run.configuration_snapshot
        == original_configuration
    )

    assert (
        run.configuration_snapshot
        != experiment.configuration
    )


def test_training_run_dataset_checksum(
    db_session,
    make_run,
    dataset,
):
    run = make_run()

    db_session.refresh(run)

    assert run.dataset_checksum == dataset.sha256_checksum


def test_training_run_environment_metadata(
    db_session,
    make_run,
):
    run = make_run()

    db_session.refresh(run)

    assert run.environment_metadata == {
        "python": "3.11",
        "scikit_learn": "test-version",
    }


def test_pending_to_running(
    db_session,
    make_run,
):
    run = make_run()

    run.status = "running"
    run.started_at = run.created_at + timedelta(seconds=1)

    db_session.flush()
    db_session.refresh(run)

    assert run.status == "running"
    assert run.started_at is not None
    assert run.completed_at is None


def test_running_to_succeeded(
    db_session,
    make_run,
):
    run = make_run()

    run.status = "running"
    run.started_at = run.created_at + timedelta(seconds=1)

    db_session.flush()

    run.status = "succeeded"
    run.completed_at = run.started_at + timedelta(seconds=2)

    run.best_model_name = "random_forest"
    run.best_cv_score = 0.95

    run.selection_result = {
        "best_model_name": "random_forest",
    }

    run.evaluation_result = {
        "metrics": {"accuracy": 0.96},
    }

    run.training_metadata = {
        "train_size": 80,
        "test_size": 20,
    }

    db_session.flush()
    db_session.refresh(run)

    assert run.status == "succeeded"
    assert run.best_cv_score == pytest.approx(0.95)
    assert run.completed_at >= run.started_at
    assert run.error_message is None


def test_running_to_failed(
    db_session,
    make_run,
):
    run = make_run()

    run.status = "running"
    run.started_at = run.created_at + timedelta(seconds=1)

    db_session.flush()

    run.status = "failed"
    run.completed_at = run.started_at + timedelta(seconds=1)
    run.error_message = "Training could not be completed."

    db_session.flush()
    db_session.refresh(run)

    assert run.status == "failed"
    assert run.error_message is not None
    assert run.best_model_name is None
    assert run.evaluation_result is None


def test_pending_to_failed(
    db_session,
    make_run,
):
    run = make_run()

    run.status = "failed"
    run.completed_at = run.created_at + timedelta(seconds=1)
    run.error_message = "Dataset could not be loaded."

    db_session.flush()
    db_session.refresh(run)

    assert run.status == "failed"
    assert run.started_at is None
    assert run.completed_at is not None


def test_failed_run_preserves_candidate_results(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    run = make_run(
        status="failed",
        created_at=now,
        completed_at=now,
        error_message="No candidate completed training.",
        selection_result={
            "successful_count": 0,
            "failed_count": 5,
        },
    )

    db_session.refresh(run)

    assert run.selection_result["failed_count"] == 5
    assert run.evaluation_result is None


def test_successful_result_jsonb_roundtrip(
    db_session,
    make_run,
):
    values = successful_run_values()

    run = make_run(**values)

    db_session.refresh(run)

    assert run.selection_result == values["selection_result"]
    assert run.evaluation_result == values["evaluation_result"]
    assert run.training_metadata == values["training_metadata"]


# ============================================================
# Training run database constraints
# ============================================================


@pytest.mark.parametrize(
    "status",
    ["invalid", "completed", "cancelled", ""],
)
def test_reject_invalid_status(
    db_session,
    make_run,
    status,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_status",
        lambda: make_run(status=status),
    )


@pytest.mark.parametrize(
    "checksum",
    [
        "a" * 63,
        "A" * 64,
        "g" * 64,
        "",
    ],
)
def test_reject_invalid_dataset_checksum(
    db_session,
    make_run,
    checksum,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_checksum",
        lambda: make_run(dataset_checksum=checksum),
    )


@pytest.mark.parametrize(
    "field,constraint",
    [
        (
            "configuration_snapshot",
            "ck_training_runs_configuration_object",
        ),
        (
            "environment_metadata",
            "ck_training_runs_environment_object",
        ),
        (
            "selection_result",
            "ck_training_runs_selection_object",
        ),
    ],
)
@pytest.mark.parametrize(
    "value",
    [[], "invalid", 123],
)
def test_reject_invalid_training_jsonb(
    db_session,
    make_run,
    field,
    constraint,
    value,
):
    assert_constraint_violation(
        db_session,
        constraint,
        lambda: make_run(**{field: value}),
    )


@pytest.mark.parametrize(
    "field,constraint",
    [
        (
            "evaluation_result",
            "ck_training_runs_evaluation_object",
        ),
        (
            "training_metadata",
            "ck_training_runs_metadata_object",
        ),
    ],
)
def test_reject_invalid_successful_result_jsonb(
    db_session,
    make_run,
    field,
    constraint,
):
    values = successful_run_values()
    values[field] = []

    assert_constraint_violation(
        db_session,
        constraint,
        lambda: make_run(**values),
    )


@pytest.mark.parametrize(
    "score",
    [-0.01, 1.01, float("inf"), float("-inf"), float("nan")],
)
def test_reject_invalid_cv_score(
    db_session,
    make_run,
    score,
):
    values = successful_run_values()
    values["best_cv_score"] = score

    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_cv_score",
        lambda: make_run(**values),
    )


def test_reject_unsupported_best_model(
    db_session,
    make_run,
):
    values = successful_run_values()
    values["best_model_name"] = "unsupported_model"

    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_best_model",
        lambda: make_run(**values),
    )


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "knn",
        "decision_tree",
        "random_forest",
        "svm",
    ],
)
def test_accept_supported_best_models(
    make_run,
    model_name,
):
    values = successful_run_values()
    values["best_model_name"] = model_name

    run = make_run(**values)

    assert run.best_model_name == model_name


@pytest.mark.parametrize("score", [0.0, 1.0])
def test_accept_cv_score_boundaries(
    make_run,
    score,
):
    values = successful_run_values()
    values["best_cv_score"] = score

    run = make_run(**values)

    assert run.best_cv_score == score


@pytest.mark.parametrize(
    "field",
    [
        "started_at",
        "completed_at",
        "best_model_name",
        "best_cv_score",
        "selection_result",
        "evaluation_result",
        "training_metadata",
    ],
)
def test_reject_incomplete_successful_run(
    db_session,
    make_run,
    field,
):
    values = successful_run_values()
    values[field] = None

    assert_constraint_violation(
        db_session,
        "ck_training_runs_successful_results",
        lambda: make_run(**values),
    )


@pytest.mark.parametrize(
    "field,value",
    [
        ("best_model_name", "random_forest"),
        ("best_cv_score", 0.95),
        ("evaluation_result", {}),
        ("training_metadata", {}),
    ],
)
def test_reject_final_results_on_pending_run(
    db_session,
    make_run,
    field,
    value,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_final_results_status",
        lambda: make_run(**{field: value}),
    )


@pytest.mark.parametrize(
    "message",
    [None, "", "   "],
)
def test_failed_run_requires_error_message(
    db_session,
    make_run,
    message,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_failed_details",
        lambda: make_run(
            status="failed",
            created_at=now,
            completed_at=now,
            error_message=message,
        ),
    )


def test_failed_run_requires_completion_timestamp(
    db_session,
    make_run,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_failed_details",
        lambda: make_run(
            status="failed",
            error_message="Training failed.",
        ),
    )


def test_reject_excessive_error_message(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_error_length",
        lambda: make_run(
            status="failed",
            created_at=now,
            completed_at=now,
            error_message="x" * 1001,
        ),
    )


def test_reject_error_message_on_pending_run(
    db_session,
    make_run,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_error_status",
        lambda: make_run(
            error_message="Unexpected error.",
        ),
    )


# ============================================================
# Timestamp consistency
# ============================================================


def test_reject_started_at_before_creation(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_started_at",
        lambda: make_run(
            status="running",
            created_at=now,
            started_at=now - timedelta(seconds=1),
        ),
    )


def test_reject_completed_at_before_creation(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_valid_completed_at",
        lambda: make_run(
            status="failed",
            created_at=now,
            completed_at=now - timedelta(seconds=1),
            error_message="Training failed.",
        ),
    )


def test_reject_completed_at_before_started_at(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_timestamp_order",
        lambda: make_run(
            status="failed",
            created_at=now,
            started_at=now + timedelta(seconds=2),
            completed_at=now + timedelta(seconds=1),
            error_message="Training failed.",
        ),
    )


@pytest.mark.parametrize(
    "field",
    ["started_at", "completed_at"],
)
def test_pending_run_rejects_execution_timestamps(
    db_session,
    make_run,
    field,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_pending_timestamps",
        lambda: make_run(
            created_at=now,
            **{field: now},
        ),
    )


def test_running_run_requires_started_at(
    db_session,
    make_run,
):
    assert_constraint_violation(
        db_session,
        "ck_training_runs_running_timestamps",
        lambda: make_run(status="running"),
    )


def test_running_run_rejects_completed_at(
    db_session,
    make_run,
):
    now = datetime.now(timezone.utc)

    assert_constraint_violation(
        db_session,
        "ck_training_runs_running_timestamps",
        lambda: make_run(
            status="running",
            created_at=now,
            started_at=now,
            completed_at=now,
        ),
    )


# ============================================================
# Active run uniqueness and historical tracking
# ============================================================


def active_run_values(status):
    now = datetime.now(timezone.utc)

    return {
        "status": status,
        "created_at": now,
        "started_at": now if status == "running" else None,
    }


@pytest.mark.parametrize(
    "first_status,second_status",
    [
        ("pending", "pending"),
        ("pending", "running"),
        ("running", "pending"),
        ("running", "running"),
    ],
)
def test_reject_multiple_active_runs(
    db_session,
    make_run,
    first_status,
    second_status,
):
    first_run = make_run(
        **active_run_values(first_status)
    )

    assert_constraint_violation(
        db_session,
        "uq_training_runs_active_experiment",
        lambda: make_run(
            **active_run_values(second_status)
        ),
    )

    db_session.refresh(first_run)

    assert first_run.status == first_status


def test_completed_runs_allow_new_active_run(
    make_run,
):
    first = make_run(**successful_run_values())
    second = make_run(**successful_run_values())
    third = make_run()

    assert first.id != second.id
    assert second.id != third.id
    assert first.status == "succeeded"
    assert second.status == "succeeded"
    assert third.status == "pending"


def test_failed_run_releases_active_slot(
    db_session,
    make_run,
):
    first = make_run()

    first.status = "failed"
    first.completed_at = (
        first.created_at + timedelta(seconds=1)
    )
    first.error_message = "Training failed."

    db_session.flush()

    second = make_run()

    assert first.status == "failed"
    assert second.status == "pending"


def test_different_experiments_allow_active_runs(
    db_session,
    experiment,
    make_run,
):
    second_experiment = Experiment(
        dataset_id=experiment.dataset_id,
        name="Second Experiment",
        configuration=deepcopy(
            experiment.configuration
        ),
    )

    db_session.add(second_experiment)
    db_session.flush()

    first = make_run()

    second = make_run(
        experiment_id=second_experiment.id
    )

    assert first.status == "pending"
    assert second.status == "pending"
    assert first.experiment_id != second.experiment_id


def test_training_run_history_preserved(
    db_session,
    experiment,
    make_run,
):
    first = make_run(**successful_run_values())
    second = make_run(**successful_run_values())

    runs = db_session.scalars(
        select(TrainingRun).where(
            TrainingRun.experiment_id == experiment.id
        )
    ).all()

    assert len(runs) == 2

    assert {run.id for run in runs} == {
        first.id,
        second.id,
    }


# ============================================================
# Foreign keys and deletion behavior
# ============================================================


def test_reject_nonexistent_experiment(
    db_session,
    make_run,
):
    assert_constraint_violation(
        db_session,
        "training_runs_experiment_id_fkey",
        lambda: make_run(
            experiment_id=uuid.uuid4()
        ),
    )


def test_restrict_dataset_deletion(
    db_session,
    dataset,
    experiment,
):
    dataset_id = dataset.id

    def operation():
        db_session.execute(
            delete(Dataset).where(
                Dataset.id == dataset_id
            )
        )

    assert_constraint_violation(
        db_session,
        "experiments_dataset_id_fkey",
        operation,
    )

    assert db_session.get(Dataset, dataset_id) is not None


def test_experiment_deletion_cascades_to_runs(
    db_session,
    experiment,
    dataset,
    make_run,
):
    first = make_run(**successful_run_values())
    second = make_run(**successful_run_values())

    experiment_id = experiment.id
    dataset_id = dataset.id
    run_ids = [first.id, second.id]

    db_session.execute(
        delete(Experiment).where(
            Experiment.id == experiment_id
        )
    )

    db_session.flush()
    db_session.expire_all()

    remaining_runs = db_session.scalars(
        select(TrainingRun).where(
            TrainingRun.id.in_(run_ids)
        )
    ).all()

    assert remaining_runs == []
    assert db_session.get(Experiment, experiment_id) is None
    assert db_session.get(Dataset, dataset_id) is not None
