
from copy import deepcopy
from dataclasses import replace
from io import BytesIO
from uuid import uuid4

import pytest

from sqlalchemy import select
from sklearn.datasets import load_iris

from app.config import get_settings

from app.models import (
    Dataset,
    Experiment,
    TrainingRun,
    User,
)

from app.schemas.experiment import (
    ExperimentCreateRequest,
    ExperimentUpdateRequest,
)

from app.schemas.training import ExperimentConfig

from app.services.dataset import create_dataset

from app.services.experiment import (
    create_experiment,
    update_experiment,
    delete_experiment,
    ExperimentNotFoundError,
    ExperimentHasActiveRunError,
)

from app.services.training_run import (
    TrainingExecutionContext,
    TrainingRunNotFoundError,
    TrainingRunConflictError,
    InvalidTrainingRunStateError,
    InvalidTrainingResultError,
    TrainingRunPersistenceError,
    create_running_training_run,
    complete_training_run,
    fail_training_run,
    execute_training_run,
    get_owned_training_run,
    get_training_run,
    list_training_runs,
)

from app.ml_engine.trainer import (
    train_classification_model,
)

from app.utils.dataset_loader import (
    load_dataset_dataframe,
)


pytestmark = pytest.mark.integration


# ============================================================
# Configuration helpers
# ============================================================


def make_config(
    target="target",
    excluded=(),
    metric="f1_macro",
    selected_models=None,
):
    training = {
        "selection_metric": metric,
    }

    if selected_models is not None:
        training["selected_models"] = selected_models

    return ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": target,
                "excluded_columns": excluded,
            },
        },
        "training": training,
    })


# ============================================================
# User fixtures
# ============================================================


@pytest.fixture
def make_user(db_session):

    def factory():
        user = User(
            full_name="Training Run Test User",
            email=f"{uuid4().hex}@example.com",
            hashed_password="test-only-password-hash",
            is_active=True,
        )

        db_session.add(user)
        db_session.flush()
        db_session.commit()

        return user

    return factory


@pytest.fixture
def owner(make_user):
    return make_user()


@pytest.fixture
def other_user(make_user):
    return make_user()


# ============================================================
# Dataset fixtures
# ============================================================


@pytest.fixture
def settings(tmp_path):
    return get_settings().model_copy(
        update={
            "dataset_storage_dir": tmp_path / "datasets",
            "model_storage_dir": tmp_path / "models",
        }
    )

@pytest.fixture
def iris_dataframe():
    return load_iris(as_frame=True).frame


@pytest.fixture
def make_dataset(
    db_session,
    settings,
    iris_dataframe,
):

    def factory(user_id, dataframe=None):

        if dataframe is None:
            dataframe = iris_dataframe.copy(deep=True)

        source = BytesIO(
            dataframe.to_csv(
                index=False
            ).encode("utf-8")
        )

        return create_dataset(
            db=db_session,
            user_id=user_id,
            source=source,
            original_filename="iris_training.csv",
            settings=settings,
        )

    return factory


@pytest.fixture
def dataset(owner, make_dataset):
    return make_dataset(owner.id)


@pytest.fixture
def foreign_dataset(other_user, make_dataset):
    return make_dataset(other_user.id)


# ============================================================
# Experiment fixtures
# ============================================================


@pytest.fixture
def make_experiment(db_session):

    def factory(
        user_id,
        dataset_id,
        configuration=None,
        name="Training Run Experiment",
    ):

        if configuration is None:
            configuration = make_config()

        request = ExperimentCreateRequest(
            dataset_id=dataset_id,
            name=name,
            description="Training run integration test.",
            configuration=configuration,
        )

        return create_experiment(
            db=db_session,
            user_id=user_id,
            request=request,
        )

    return factory


@pytest.fixture
def experiment(
    owner,
    dataset,
    make_experiment,
):
    return make_experiment(
        owner.id,
        dataset.id,
    )


@pytest.fixture
def foreign_experiment(
    other_user,
    foreign_dataset,
    make_experiment,
):
    return make_experiment(
        other_user.id,
        foreign_dataset.id,
    )


# ============================================================
# Training fixtures
# ============================================================


@pytest.fixture
def running_context(
    db_session,
    owner,
    experiment,
):
    return create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )


@pytest.fixture
def training_result(
    running_context,
    settings,
):
    dataframe = load_dataset_dataframe(
        dataset=running_context.dataset,
        settings=settings,
    )

    return train_classification_model(
        dataframe=dataframe,
        config=running_context.configuration,
    )


@pytest.fixture
def successful_run(
    db_session,
    running_context,
    training_result,
    settings,
):
    return complete_training_run(
        db=db_session,
        context=running_context,
        result=training_result,
        settings=settings,
    )

# ============================================================
# Fixture and training run creation tests
# ============================================================


def test_iris_dataset_fixture(
    dataset,
    iris_dataframe,
):
    assert iris_dataframe.shape == (150, 5)

    assert dataset.row_count == 150

    assert dataset.column_count == 5

    assert "target" in dataset.column_names

    assert len(dataset.sha256_checksum) == 64


def test_create_running_training_run(
    db_session,
    owner,
    experiment,
    dataset,
):
    context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert isinstance(
        context,
        TrainingExecutionContext,
    )

    assert context.user_id == owner.id

    assert context.experiment_id == experiment.id

    assert context.dataset.id == dataset.id

    stored = db_session.get(
        TrainingRun,
        context.run_id,
    )

    assert stored is not None

    assert stored.status == "running"

    assert stored.started_at is not None

    assert stored.completed_at is None

    assert stored.best_model_name is None

    assert stored.best_cv_score is None

    assert stored.error_message is None

    assert stored.selection_result is None

    assert stored.evaluation_result is None

    assert stored.training_metadata is None


def test_configuration_snapshot(
    db_session,
    running_context,
    experiment,
):
    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.configuration_snapshot == (
        experiment.configuration.model_dump(
            mode="json"
        )
    )


def test_dataset_checksum_snapshot(
    db_session,
    running_context,
    dataset,
):
    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.dataset_checksum == (
        dataset.sha256_checksum
    )


def test_environment_metadata_persistence(
    db_session,
    running_context,
):
    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    expected_keys = {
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

    assert set(
        stored.environment_metadata
    ) == expected_keys

    assert all(
        isinstance(value, str)
        and value.strip()
        for value in (
            stored.environment_metadata.values()
        )
    )


def test_dataset_metadata_is_independent(
    db_session,
    running_context,
    dataset,
):
    stored_dataset = db_session.get(
        Dataset,
        dataset.id,
    )

    assert running_context.dataset is not stored_dataset

    assert (
        running_context.dataset.column_names
        == stored_dataset.column_names
    )

    assert (
        running_context.dataset.column_names
        is not stored_dataset.column_names
    )

    assert (
        running_context.dataset.column_types
        is not stored_dataset.column_types
    )


def test_duplicate_active_training_run(
    db_session,
    owner,
    experiment,
    running_context,
):
    with pytest.raises(
        TrainingRunConflictError
    ):
        create_running_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"

    runs = db_session.scalars(
        select(TrainingRun).where(
            TrainingRun.experiment_id
            == experiment.id
        )
    ).all()

    assert len(runs) == 1


def test_create_run_for_nonexistent_experiment(
    db_session,
    owner,
):
    with pytest.raises(
        ExperimentNotFoundError
    ):
        create_running_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=uuid4(),
        )


def test_create_run_for_foreign_experiment(
    db_session,
    owner,
    foreign_experiment,
):
    with pytest.raises(
        ExperimentNotFoundError
    ):
        create_running_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=foreign_experiment.id,
        )


def test_active_run_prevents_experiment_deletion(
    db_session,
    owner,
    experiment,
    running_context,
):
    with pytest.raises(
        ExperimentHasActiveRunError
    ):
        delete_experiment(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored is not None

    assert stored.status == "running"


# ============================================================
# Successful training execution and persistence
# ============================================================


def test_complete_successful_training_run(
    db_session,
    running_context,
    successful_run,
):
    assert successful_run.id == running_context.run_id

    assert successful_run.status == "succeeded"

    assert successful_run.best_model_name is not None

    assert successful_run.best_cv_score is not None

    assert 0 <= successful_run.best_cv_score <= 1

    assert successful_run.error_message is None

    assert successful_run.started_at is not None

    assert successful_run.completed_at is not None

    assert (
        successful_run.completed_at
        >= successful_run.started_at
    )

    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "succeeded"

    assert (
        stored.best_model_name
        == successful_run.best_model_name
    )

    assert stored.best_cv_score == pytest.approx(
        successful_run.best_cv_score
    )


def test_execute_complete_training_workflow(
    db_session,
    owner,
    experiment,
    settings,
):
    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "succeeded"

    assert response.experiment_id == experiment.id

    assert response.best_model_name == "svm"

    assert response.best_cv_score == pytest.approx(
        0.9665359477124185
    )

    assert (
        response.evaluation_result.metrics.accuracy
        == pytest.approx(0.9666666666666667)
    )

    assert response.training_metadata.train_size == 120

    assert response.training_metadata.test_size == 30

    assert response.training_metadata.total_size == 150

    assert response.training_metadata.feature_count == 4

    assert response.training_metadata.class_count == 3

    assert response.selection_result.successful_count == 5

    assert response.selection_result.failed_count == 0

    assert response.selection_result.skipped_count == 0


def test_model_selection_results_persisted(
    db_session,
    successful_run,
):
    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    selection = stored.selection_result

    assert selection is not None

    assert selection["selection_metric"] == "f1_macro"

    assert selection["n_splits"] == 5

    assert len(selection["candidates"]) == 5

    assert len(selection["ranked_candidates"]) == 5

    assert (
        selection["best_model_name"]
        == stored.best_model_name
    )

    for candidate in selection["candidates"]:
        assert candidate["status"] == "success"

        assert len(candidate["fold_scores"]) == 5

        assert 0 <= candidate["mean_score"] <= 1

        assert candidate["std_score"] >= 0


def test_computed_fields_not_persisted(
    db_session,
    successful_run,
):
    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    assert (
        "successful_count"
        not in stored.selection_result
    )

    assert (
        "failed_count"
        not in stored.selection_result
    )

    assert (
        "skipped_count"
        not in stored.selection_result
    )

    assert successful_run.selection_result.successful_count == 5


def test_evaluation_results_persisted(
    db_session,
    successful_run,
):
    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    evaluation = stored.evaluation_result

    assert evaluation is not None

    assert evaluation["sample_count"] == 30

    assert evaluation["class_count"] == 3

    expected_metrics = {
        "accuracy",
        "balanced_accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
    }

    assert set(evaluation["metrics"]) == expected_metrics

    assert all(
        0 <= score <= 1
        for score in evaluation["metrics"].values()
    )

    matrix = evaluation["confusion_matrix"]["matrix"]

    assert len(matrix) == 3

    assert all(len(row) == 3 for row in matrix)

    assert sum(
        sum(row) for row in matrix
    ) == 30

    assert len(
        evaluation["classification_report"]
    ) == 3


def test_training_metadata_persisted(
    db_session,
    successful_run,
):
    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    metadata = stored.training_metadata

    assert metadata is not None

    assert metadata["train_size"] == 120

    assert metadata["test_size"] == 30

    assert metadata["total_size"] == 150

    assert metadata["feature_count"] == 4

    assert metadata["class_count"] == 3

    assert metadata["target_column"] == "target"

    assert metadata["excluded_columns"] == []

    assert len(
        metadata["feature_schema"]["feature_columns"]
    ) == 4

    assert len(
        metadata["feature_schema"]["numerical_columns"]
    ) == 4

    assert (
        metadata["feature_schema"]["categorical_columns"]
        == []
    )

    assert (
        metadata["feature_schema"]["boolean_columns"]
        == []
    )

    assert metadata["durations"]["total_seconds"] >= 0


def test_training_durations_persisted(
    db_session,
    successful_run,
):
    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    durations = stored.training_metadata["durations"]

    expected_keys = {
        "data_preparation_seconds",
        "model_selection_seconds",
        "final_training_seconds",
        "evaluation_seconds",
        "total_seconds",
    }

    assert set(durations) == expected_keys

    assert all(
        duration >= 0
        for duration in durations.values()
    )

    stage_total = sum(
        value
        for key, value in durations.items()
        if key != "total_seconds"
    )

    assert durations["total_seconds"] >= stage_total


def test_configuration_snapshot_preserved_after_update(
    db_session,
    owner,
    experiment,
    running_context,
    training_result,
    settings,
):
    original_configuration = (
        running_context.configuration.model_dump(
            mode="json"
        )
    )

    new_configuration = make_config(
        metric="accuracy",
        selected_models=["decision_tree"],
    )

    updated = update_experiment(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        request=ExperimentUpdateRequest(
            configuration=new_configuration,
        ),
    )

    assert (
        updated.configuration.training.selection_metric
        == "accuracy"
    )

    response = complete_training_run(
        db=db_session,
        context=running_context,
        result=training_result,
        settings=settings,
    )

    assert response.status == "succeeded"

    assert (
        response.configuration_snapshot.model_dump(
            mode="json"
        )
        == original_configuration
    )

    assert (
        response.selection_result.selection_metric
        == "f1_macro"
    )

    assert len(
        response.selection_result.candidates
    ) == 5


def test_new_run_allowed_after_success(
    db_session,
    owner,
    experiment,
    successful_run,
):
    new_context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert new_context.run_id != successful_run.id

    previous = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    current = db_session.get(
        TrainingRun,
        new_context.run_id,
    )

    assert previous.status == "succeeded"

    assert current.status == "running"


def test_successful_run_roundtrip(
    db_session,
    owner,
    experiment,
    successful_run,
):
    db_session.expire_all()

    retrieved = get_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        run_id=successful_run.id,
    )

    assert (
        retrieved.model_dump(mode="json")
        == successful_run.model_dump(mode="json")
    )


# ============================================================
# Failed training execution and lifecycle tests
# ============================================================


def test_fail_running_training_run(
    db_session,
    running_context,
):
    response = fail_training_run(
        db=db_session,
        context=running_context,
        error_message="Test training failure.",
    )

    assert response.id == running_context.run_id
    assert response.status == "failed"
    assert response.error_message == "Test training failure."

    assert response.started_at is not None
    assert response.completed_at is not None
    assert response.completed_at >= response.started_at

    assert response.best_model_name is None
    assert response.best_cv_score is None
    assert response.evaluation_result is None
    assert response.training_metadata is None

    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "failed"
    assert stored.error_message == response.error_message


def test_new_run_allowed_after_failure(
    db_session,
    owner,
    experiment,
    running_context,
):
    fail_training_run(
        db=db_session,
        context=running_context,
        error_message="Test failure.",
    )

    new_context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert new_context.run_id != running_context.run_id

    previous = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    current = db_session.get(
        TrainingRun,
        new_context.run_id,
    )

    assert previous.status == "failed"
    assert current.status == "running"


@pytest.mark.parametrize(
    "error_message",
    [
        "",
        "   ",
        "x" * 1001,
        None,
        123,
    ],
)
def test_invalid_failure_message(
    db_session,
    running_context,
    error_message,
):
    with pytest.raises(ValueError):
        fail_training_run(
            db=db_session,
            context=running_context,
            error_message=error_message,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"
    assert stored.error_message is None


def test_cannot_fail_successful_run(
    db_session,
    running_context,
    successful_run,
):
    with pytest.raises(InvalidTrainingRunStateError):
        fail_training_run(
            db=db_session,
            context=running_context,
            error_message="Invalid transition.",
        )

    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    assert stored.status == "succeeded"
    assert stored.error_message is None


def test_cannot_fail_already_failed_run(
    db_session,
    running_context,
):
    fail_training_run(
        db=db_session,
        context=running_context,
        error_message="Original failure.",
    )

    with pytest.raises(InvalidTrainingRunStateError):
        fail_training_run(
            db=db_session,
            context=running_context,
            error_message="Replacement failure.",
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "failed"
    assert stored.error_message == "Original failure."


def test_cannot_complete_already_successful_run(
    db_session,
    running_context,
    training_result,
    successful_run,
    settings,
):
    with pytest.raises(InvalidTrainingRunStateError):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=training_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    assert stored.status == "succeeded"


def test_cannot_complete_failed_run(
    db_session,
    running_context,
    training_result,
    settings,
):
    fail_training_run(
        db=db_session,
        context=running_context,
        error_message="Original failure.",
    )

    with pytest.raises(InvalidTrainingRunStateError):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=training_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "failed"
    assert stored.best_model_name is None
    assert stored.evaluation_result is None


# ============================================================
# Actual training execution failures
# ============================================================


def test_execute_with_missing_dataset_file(
    db_session,
    owner,
    experiment,
    dataset,
    settings,
):
    stored_dataset = db_session.get(
        Dataset,
        dataset.id,
    )

    file_path = (
        settings.dataset_storage_path
        / stored_dataset.storage_filename
    )

    file_path.unlink()

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "Dataset could not be loaded or failed "
        "integrity verification."
    )

    assert response.best_model_name is None
    assert response.evaluation_result is None


def test_execute_with_corrupted_dataset(
    db_session,
    owner,
    experiment,
    dataset,
    settings,
):
    stored_dataset = db_session.get(
        Dataset,
        dataset.id,
    )

    file_path = (
        settings.dataset_storage_path
        / stored_dataset.storage_filename
    )

    original = file_path.read_bytes()

    # Modify file contents without changing file size.
    corrupted = b"X" + original[1:]

    assert len(corrupted) == len(original)
    assert corrupted != original

    file_path.write_bytes(corrupted)

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "Dataset could not be loaded or failed "
        "integrity verification."
    )


def test_execute_with_single_class_target(
    db_session,
    owner,
    make_dataset,
    make_experiment,
    iris_dataframe,
    settings,
):
    dataframe = iris_dataframe.copy(deep=True)

    dataframe["target"] = 0

    dataset = make_dataset(
        owner.id,
        dataframe=dataframe,
    )

    experiment = make_experiment(
        owner.id,
        dataset.id,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "Dataset or preprocessing configuration "
        "is unsuitable for classification."
    )

    assert response.selection_result is None
    assert response.evaluation_result is None


def test_execute_with_insufficient_cv_samples(
    db_session,
    owner,
    make_dataset,
    make_experiment,
    iris_dataframe,
    settings,
):
    dataframe = (
        iris_dataframe
        .groupby("target")
        .head(5)
        .reset_index(drop=True)
    )

    assert len(dataframe) == 15

    dataset = make_dataset(
        owner.id,
        dataframe=dataframe,
    )

    experiment = make_experiment(
        owner.id,
        dataset.id,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "Cross-validation could not be performed "
        "with the selected configuration."
    )


def test_execute_when_all_candidates_skipped(
    db_session,
    owner,
    dataset,
    make_experiment,
    settings,
):
    configuration = make_config(
        selected_models=["knn"],
    )

    payload = configuration.model_dump(mode="json")

    payload["training"]["hyperparameters"]["knn"][
        "n_neighbors"
    ] = 100

    configuration = ExperimentConfig.model_validate(
        payload
    )

    experiment = make_experiment(
        owner.id,
        dataset.id,
        configuration=configuration,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "No candidate model completed "
        "cross-validation successfully."
    )

    assert response.selection_result is not None
    assert response.selection_result.successful_count == 0
    assert response.selection_result.skipped_count == 1
    assert response.selection_result.best_model_name is None

    assert response.best_model_name is None
    assert response.evaluation_result is None

    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        response.id,
    )

    assert stored.selection_result is not None

    assert (
        stored.selection_result["candidates"][0]["status"]
        == "skipped"
    )

# ============================================================
# Invalid result and finalization recovery tests
# ============================================================


def test_reject_configuration_mismatch(
    db_session,
    running_context,
    training_result,
    settings,
):
    invalid_result = replace(
        training_result,
        config=make_config(metric="accuracy"),
    )

    with pytest.raises(
        InvalidTrainingResultError,
        match="configuration",
    ):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=invalid_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"
    assert stored.best_model_name is None


def test_reject_dataset_checksum_mismatch(
    db_session,
    running_context,
    training_result,
    settings,
):
    running_context.dataset.sha256_checksum = "0" * 64

    with pytest.raises(
        InvalidTrainingResultError,
        match="checksum",
    ):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=training_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"
    assert stored.best_model_name is None


def test_reject_dataset_sample_count_mismatch(
    db_session,
    running_context,
    training_result,
    settings,
):
    running_context.dataset.row_count += 1

    with pytest.raises(
        InvalidTrainingResultError,
        match="sample count",
    ):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=training_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"


def test_reject_invalid_evaluation_result(
    db_session,
    running_context,
    training_result,
    settings,
):
    evaluation = deepcopy(
        training_result.evaluation_result
    )

    evaluation["metrics"]["accuracy"] = 1.5

    invalid_result = replace(
        training_result,
        evaluation_result=evaluation,
    )

    with pytest.raises(InvalidTrainingResultError):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=invalid_result,
            settings=settings,
        )

    stored = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored.status == "running"
    assert stored.evaluation_result is None


def test_execute_recovers_from_invalid_result(
    db_session,
    owner,
    experiment,
    settings,
    monkeypatch,
):
    def invalid_trainer(dataframe, config):
        result = train_classification_model(
            dataframe=dataframe,
            config=config,
        )

        evaluation = deepcopy(
            result.evaluation_result
        )

        evaluation["metrics"]["accuracy"] = 1.5

        return replace(
            result,
            evaluation_result=evaluation,
        )

    monkeypatch.setattr(
        "app.services.training_run.train_classification_model",
        invalid_trainer,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "Training results failed consistency validation."
    )

    assert response.best_model_name is None
    assert response.evaluation_result is None

    db_session.expire_all()

    stored = db_session.get(
        TrainingRun,
        response.id,
    )

    assert stored.status == "failed"

    # A validation failure must not permanently
    # block subsequent training executions.

    new_context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert new_context.run_id != response.id


def test_unexpected_training_error_is_sanitized(
    db_session,
    owner,
    experiment,
    settings,
    monkeypatch,
):
    sensitive_message = (
        "Internal failure at /private/test/secret.csv"
    )

    def failing_trainer(*args, **kwargs):
        raise RuntimeError(sensitive_message)

    monkeypatch.setattr(
        "app.services.training_run.train_classification_model",
        failing_trainer,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "An unexpected error occurred during training."
    )

    assert sensitive_message not in response.error_message
    assert "/private/" not in response.error_message


# ============================================================
# Individual training run retrieval
# ============================================================


def test_get_running_training_run(
    db_session,
    owner,
    experiment,
    running_context,
):
    response = get_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        run_id=running_context.run_id,
    )

    assert response.id == running_context.run_id
    assert response.status == "running"
    assert response.completed_at is None
    assert response.evaluation_result is None


def test_get_failed_training_run(
    db_session,
    owner,
    experiment,
    running_context,
):
    failed = fail_training_run(
        db=db_session,
        context=running_context,
        error_message="Test failure.",
    )

    retrieved = get_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        run_id=failed.id,
    )

    assert retrieved.status == "failed"

    assert (
        retrieved.model_dump(mode="json")
        == failed.model_dump(mode="json")
    )


def test_get_nonexistent_training_run(
    db_session,
    owner,
    experiment,
):
    with pytest.raises(TrainingRunNotFoundError):
        get_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
            run_id=uuid4(),
        )


def test_get_training_run_from_foreign_experiment(
    db_session,
    other_user,
    experiment,
    running_context,
):
    with pytest.raises(ExperimentNotFoundError):
        get_training_run(
            db=db_session,
            user_id=other_user.id,
            experiment_id=experiment.id,
            run_id=running_context.run_id,
        )


def test_get_run_from_wrong_experiment(
    db_session,
    owner,
    dataset,
    make_experiment,
    running_context,
):
    another_experiment = make_experiment(
        owner.id,
        dataset.id,
        name="Another Experiment",
    )

    with pytest.raises(TrainingRunNotFoundError):
        get_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=another_experiment.id,
            run_id=running_context.run_id,
        )


def test_get_run_from_nonexistent_experiment(
    db_session,
    owner,
    running_context,
):
    with pytest.raises(ExperimentNotFoundError):
        get_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=uuid4(),
            run_id=running_context.run_id,
        )


# ============================================================
# Training history fixture
# ============================================================


@pytest.fixture
def training_history(
    db_session,
    owner,
    experiment,
):
    runs = []

    for index in range(5):
        context = create_running_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
        )

        response = fail_training_run(
            db=db_session,
            context=context,
            error_message=f"Test failure {index + 1}.",
        )

        runs.append(response)

    return runs


# ============================================================
# Training history retrieval
# ============================================================


def test_empty_training_history(
    db_session,
    owner,
    experiment,
):
    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.experiment_id == experiment.id
    assert response.runs == []
    assert response.total == 0
    assert response.limit == 20
    assert response.offset == 0


def test_list_training_history(
    db_session,
    owner,
    experiment,
    training_history,
):
    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 5
    assert len(response.runs) == 5

    assert {
        run.id for run in response.runs
    } == {
        run.id for run in training_history
    }

    assert all(
        run.experiment_id == experiment.id
        for run in response.runs
    )


def test_training_history_newest_first(
    db_session,
    owner,
    experiment,
    training_history,
):
    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    expected = sorted(
        training_history,
        key=lambda run: (
            run.created_at,
            run.id,
        ),
        reverse=True,
    )

    assert [
        run.id for run in response.runs
    ] == [
        run.id for run in expected
    ]


def test_history_contains_all_lifecycle_statuses(
    db_session,
    owner,
    experiment,
    successful_run,
):
    failed_context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    failed = fail_training_run(
        db=db_session,
        context=failed_context,
        error_message="Test failure.",
    )

    running = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 3

    statuses = {
        run.id: run.status
        for run in response.runs
    }

    assert statuses == {
        successful_run.id: "succeeded",
        failed.id: "failed",
        running.run_id: "running",
    }


def test_history_returns_lightweight_summaries(
    db_session,
    owner,
    experiment,
    successful_run,
):
    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 1

    summary = response.runs[0].model_dump(
        mode="json"
    )

    expected_fields = {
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

    assert set(summary) == expected_fields

    assert "configuration_snapshot" not in summary
    assert "dataset_checksum" not in summary
    assert "environment_metadata" not in summary
    assert "selection_result" not in summary
    assert "evaluation_result" not in summary
    assert "training_metadata" not in summary

    assert summary["best_model_name"] == (
        successful_run.best_model_name
    )


def test_history_isolated_between_experiments(
    db_session,
    owner,
    dataset,
    experiment,
    make_experiment,
    training_history,
):
    another_experiment = make_experiment(
        owner.id,
        dataset.id,
        name="Separate Experiment",
    )

    another_context = create_running_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=another_experiment.id,
    )

    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 5

    assert another_context.run_id not in {
        run.id for run in response.runs
    }


def test_list_foreign_experiment_history(
    db_session,
    other_user,
    experiment,
    training_history,
):
    with pytest.raises(ExperimentNotFoundError):
        list_training_runs(
            db=db_session,
            user_id=other_user.id,
            experiment_id=experiment.id,
        )


def test_list_nonexistent_experiment_history(
    db_session,
    owner,
):
    with pytest.raises(ExperimentNotFoundError):
        list_training_runs(
            db=db_session,
            user_id=owner.id,
            experiment_id=uuid4(),
        )


# ============================================================
# Training history pagination
# ============================================================


@pytest.mark.parametrize(
    "limit,offset,expected_count",
    [
        (2, 0, 2),
        (2, 2, 2),
        (2, 4, 1),
        (2, 5, 0),
        (2, 100, 0),
        (1, 0, 1),
        (100, 0, 5),
    ],
)
def test_training_history_pagination(
    db_session,
    owner,
    experiment,
    training_history,
    limit,
    offset,
    expected_count,
):
    response = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        limit=limit,
        offset=offset,
    )

    assert response.total == 5
    assert response.limit == limit
    assert response.offset == offset

    assert len(response.runs) == expected_count

    expected = sorted(
        training_history,
        key=lambda run: (
            run.created_at,
            run.id,
        ),
        reverse=True,
    )

    expected_page = expected[
        offset:offset + limit
    ]

    assert [
        run.id for run in response.runs
    ] == [
        run.id for run in expected_page
    ]


def test_paginated_pages_do_not_overlap(
    db_session,
    owner,
    experiment,
    training_history,
):
    first_page = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        limit=2,
        offset=0,
    )

    second_page = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        limit=2,
        offset=2,
    )

    third_page = list_training_runs(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        limit=2,
        offset=4,
    )

    first_ids = {
        run.id for run in first_page.runs
    }

    second_ids = {
        run.id for run in second_page.runs
    }

    third_ids = {
        run.id for run in third_page.runs
    }

    assert first_ids.isdisjoint(second_ids)
    assert first_ids.isdisjoint(third_ids)
    assert second_ids.isdisjoint(third_ids)

    assert len(
        first_ids | second_ids | third_ids
    ) == 5


@pytest.mark.parametrize(
    "limit,offset",
    [
        (0, 0),
        (-1, 0),
        (101, 0),
        (20, -1),
    ],
)
def test_invalid_history_pagination(
    db_session,
    owner,
    experiment,
    limit,
    offset,
):
    with pytest.raises(ValueError):
        list_training_runs(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
            limit=limit,
            offset=offset,
        )
