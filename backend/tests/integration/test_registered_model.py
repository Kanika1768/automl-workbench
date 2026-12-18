import uuid
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from app.models import (
    Dataset,
    Experiment,
    RegisteredModel,
    TrainingRun,
    User,
)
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
        full_name="Model Registry Test User",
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
        name="Model Registry Dataset",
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
def make_experiment(
    db_session,
    dataset,
    experiment_config,
):
    def factory(**overrides):
        values = {
            "dataset_id": dataset.id,
            "name": "Model Registry Experiment",
            "description": "Model persistence test.",
            "configuration": deepcopy(
                experiment_config
            ),
        }
        values.update(overrides)
        experiment = Experiment(**values)
        db_session.add(experiment)
        db_session.flush()
        return experiment
    return factory
@pytest.fixture
def experiment(make_experiment):
    return make_experiment()
@pytest.fixture
def make_run(db_session, experiment, dataset):
    def factory(parent_experiment=None, **overrides):
        parent = (
            experiment
            if parent_experiment is None
            else parent_experiment
        )
        now = datetime.now(timezone.utc)
        values = {
            "experiment_id": parent.id,
            "configuration_snapshot": deepcopy(
                parent.configuration
            ),
            "dataset_checksum": dataset.sha256_checksum,
            "environment_metadata": {
                "python": "3.11",
                "scikit_learn": "test-version",
            },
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
        values.update(overrides)
        run = TrainingRun(**values)
        db_session.add(run)
        db_session.flush()
        return run
    return factory
@pytest.fixture
def training_run(make_run):
    return make_run()
@pytest.fixture
def make_registered_model(
    db_session,
    training_run,
):
    def factory(run=None, **overrides):
        parent = (
            training_run
            if run is None
            else run
        )
        values = {
            "training_run_id": parent.id,
            "experiment_id": parent.experiment_id,
            "version": 1,
            "artifact_filename": (
                f"{uuid.uuid4().hex}.joblib"
            ),
            "artifact_size_bytes": 4096,
            "artifact_checksum": "b" * 64,
            "class_labels": [0, 1],
        }
        values.update(overrides)
        model = RegisteredModel(**values)
        db_session.add(model)
        db_session.flush()
        return model
    return factory
@pytest.fixture
def registered_model(make_registered_model):
    return make_registered_model()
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
# ============================================================
# Registered model persistence
# ============================================================
def test_registered_model_creation(
    db_session,
    registered_model,
    training_run,
):
    model_id = registered_model.id
    db_session.expire_all()
    stored = db_session.get(
        RegisteredModel,
        model_id,
    )
    assert stored is not None
    assert isinstance(stored.id, uuid.UUID)
    assert stored.training_run_id == training_run.id
    assert stored.experiment_id == (
        training_run.experiment_id
    )
    assert stored.version == 1
def test_registered_model_default_uuid(
    registered_model,
):
    assert isinstance(
        registered_model.id,
        uuid.UUID,
    )
def test_registered_model_default_serialization_format(
    db_session,
    registered_model,
):
    db_session.refresh(registered_model)
    assert (
        registered_model.serialization_format
        == "joblib"
    )
def test_registered_model_default_timestamp(
    db_session,
    registered_model,
):
    db_session.refresh(registered_model)
    assert registered_model.created_at is not None
    assert (
        registered_model.created_at.utcoffset()
        is not None
    )
def test_artifact_metadata_roundtrip(
    db_session,
    registered_model,
):
    filename = registered_model.artifact_filename
    db_session.refresh(registered_model)
    assert (
        registered_model.artifact_filename
        == filename
    )
    assert (
        registered_model.artifact_size_bytes
        == 4096
    )
    assert (
        registered_model.artifact_checksum
        == "b" * 64
    )
@pytest.mark.parametrize(
    "labels",
    [
        [0, 1],
        [0, 1, 2],
        ["No", "Yes"],
        [
            "Iris-setosa",
            "Iris-versicolor",
            "Iris-virginica",
        ],
        [False, True],
        [1.5, 2.5],
    ],
)
def test_class_labels_jsonb_roundtrip(
    db_session,
    make_registered_model,
    labels,
):
    model = make_registered_model(
        class_labels=labels,
    )
    db_session.refresh(model)
    assert model.class_labels == labels
    assert [
        type(label)
        for label in model.class_labels
    ] == [
        type(label)
        for label in labels
    ]
def test_accept_minimum_class_count(
    db_session,
    make_registered_model,
):
    model = make_registered_model(
        class_labels=[0, 1],
    )
    db_session.refresh(model)
    assert len(model.class_labels) == 2
def test_accept_maximum_class_count(
    db_session,
    make_registered_model,
):
    labels = list(range(100))
    model = make_registered_model(
        class_labels=labels,
    )
    db_session.refresh(model)
    assert len(model.class_labels) == 100
    assert model.class_labels == labels
@pytest.mark.parametrize(
    "version",
    [1, 2, 10, 100, 1000],
)
def test_accept_positive_versions(
    db_session,
    make_registered_model,
    version,
):
    model = make_registered_model(
        version=version,
    )
    db_session.refresh(model)
    assert model.version == version
def test_multiple_versions_in_same_experiment(
    db_session,
    experiment,
    make_run,
    make_registered_model,
):
    models = []
    for version in range(1, 4):
        run = make_run()
        model = make_registered_model(
            run=run,
            version=version,
        )
        models.append(model)
    stored = db_session.scalars(
        select(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
        .order_by(RegisteredModel.version)
    ).all()
    assert len(stored) == 3
    assert [
        model.version
        for model in stored
    ] == [1, 2, 3]
    assert [
        model.id
        for model in stored
    ] == [
        model.id
        for model in models
    ]
def test_same_version_in_different_experiments(
    db_session,
    registered_model,
    make_experiment,
    make_run,
    make_registered_model,
):
    second_experiment = make_experiment(
        name="Second Experiment",
    )
    second_run = make_run(
        parent_experiment=second_experiment,
    )
    second_model = make_registered_model(
        run=second_run,
        version=1,
    )
    db_session.refresh(second_model)
    assert registered_model.version == 1
    assert second_model.version == 1
    assert (
        registered_model.experiment_id
        != second_model.experiment_id
    )
    assert registered_model.id != second_model.id
def test_training_run_without_registered_model(
    db_session,
    training_run,
):
    model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == training_run.id
        )
    )
    assert training_run.status == "succeeded"
    assert model is None
def test_artifact_size_supports_big_integer(
    db_session,
    make_registered_model,
):
    size = 3 * 1024 * 1024 * 1024
    model = make_registered_model(
        artifact_size_bytes=size,
    )
    db_session.refresh(model)
    assert model.artifact_size_bytes == size


# ============================================================
# Registered model validation constraints
# ============================================================


@pytest.mark.parametrize(
    "version",
    [0, -1, -100],
)
def test_reject_nonpositive_version(
    db_session,
    make_registered_model,
    version,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_positive_version",
        lambda: make_registered_model(
            version=version,
        ),
    )


@pytest.mark.parametrize(
    "filename",
    [
        "",
        "model.joblib",
        "a" * 31 + ".joblib",
        "A" * 32 + ".joblib",
        "g" * 32 + ".joblib",
        "a" * 32 + ".pickle",
        "a" * 32 + ".pkl",
        "../model.joblib",
        "/tmp/model.joblib",
        "folder/model.joblib",
    ],
)
def test_reject_invalid_artifact_filename(
    db_session,
    make_registered_model,
    filename,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_valid_filename",
        lambda: make_registered_model(
            artifact_filename=filename,
        ),
    )


@pytest.mark.parametrize(
    "size",
    [0, -1, -4096],
)
def test_reject_nonpositive_artifact_size(
    db_session,
    make_registered_model,
    size,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_positive_artifact_size",
        lambda: make_registered_model(
            artifact_size_bytes=size,
        ),
    )


@pytest.mark.parametrize(
    "checksum",
    [
        "",
        "a" * 63,
        "A" * 64,
        "g" * 64,
        "0" * 63 + " ",
    ],
)
def test_reject_invalid_artifact_checksum(
    db_session,
    make_registered_model,
    checksum,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_valid_checksum",
        lambda: make_registered_model(
            artifact_checksum=checksum,
        ),
    )


@pytest.mark.parametrize(
    "labels",
    [
        [],
        [0],
        list(range(101)),
        list(range(200)),
    ],
)
def test_reject_invalid_class_count(
    db_session,
    make_registered_model,
    labels,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_valid_class_count",
        lambda: make_registered_model(
            class_labels=labels,
        ),
    )


@pytest.mark.parametrize(
    "labels",
    [
        {},
        {"class": 0},
        "binary",
        123,
        True,
        None,
    ],
)
def test_reject_nonarray_class_labels(
    db_session,
    make_registered_model,
    labels,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_class_labels_array",
        lambda: make_registered_model(
            class_labels=labels,
        ),
    )


@pytest.mark.parametrize(
    "serialization_format",
    [
        "",
        "pickle",
        "onnx",
        "pytorch",
        "JOBLIB",
    ],
)
def test_reject_unsupported_serialization_format(
    db_session,
    make_registered_model,
    serialization_format,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_serialization_format",
        lambda: make_registered_model(
            serialization_format=serialization_format,
        ),
    )


# ============================================================
# Registered model uniqueness constraints
# ============================================================


def test_reject_duplicate_training_run_registration(
    db_session,
    registered_model,
    training_run,
    make_registered_model,
):
    assert_constraint_violation(
        db_session,
        "uq_registered_models_training_run_id",
        lambda: make_registered_model(
            run=training_run,
            version=2,
        ),
    )


def test_reject_duplicate_version_in_same_experiment(
    db_session,
    registered_model,
    make_run,
    make_registered_model,
):
    second_run = make_run()

    assert_constraint_violation(
        db_session,
        "uq_registered_models_experiment_version",
        lambda: make_registered_model(
            run=second_run,
            version=registered_model.version,
        ),
    )


def test_reject_duplicate_artifact_filename(
    db_session,
    registered_model,
    make_run,
    make_registered_model,
):
    second_run = make_run()

    assert_constraint_violation(
        db_session,
        "uq_registered_models_artifact_filename",
        lambda: make_registered_model(
            run=second_run,
            version=2,
            artifact_filename=(
                registered_model.artifact_filename
            ),
        ),
    )


def test_artifact_filename_unique_across_experiments(
    db_session,
    registered_model,
    make_experiment,
    make_run,
    make_registered_model,
):
    second_experiment = make_experiment(
        name="Second Experiment",
    )

    second_run = make_run(
        parent_experiment=second_experiment,
    )

    assert_constraint_violation(
        db_session,
        "uq_registered_models_artifact_filename",
        lambda: make_registered_model(
            run=second_run,
            version=1,
            artifact_filename=(
                registered_model.artifact_filename
            ),
        ),
    )


# ============================================================
# Registered model referential integrity
# ============================================================


def test_reject_nonexistent_training_run(
    db_session,
    make_registered_model,
):
    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        lambda: make_registered_model(
            training_run_id=uuid.uuid4(),
        ),
    )


def test_reject_nonexistent_experiment(
    db_session,
    make_registered_model,
):
    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        lambda: make_registered_model(
            experiment_id=uuid.uuid4(),
        ),
    )


def test_reject_mismatched_training_run_experiment(
    db_session,
    make_experiment,
    make_registered_model,
):
    second_experiment = make_experiment(
        name="Different Experiment",
    )

    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        lambda: make_registered_model(
            experiment_id=second_experiment.id,
        ),
    )


def test_reject_training_run_from_another_experiment(
    db_session,
    experiment,
    make_experiment,
    make_run,
    make_registered_model,
):
    second_experiment = make_experiment(
        name="Second Experiment",
    )

    second_run = make_run(
        parent_experiment=second_experiment,
    )

    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        lambda: make_registered_model(
            run=second_run,
            experiment_id=experiment.id,
        ),
    )


def test_reject_mismatched_experiment_update(
    db_session,
    registered_model,
    make_experiment,
):
    second_experiment = make_experiment(
        name="Different Experiment",
    )

    def operation():
        registered_model.experiment_id = (
            second_experiment.id
        )

        db_session.flush()

    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        operation,
    )


# ============================================================
# Registered model deletion protection
# ============================================================


def test_restrict_registered_training_run_deletion(
    db_session,
    registered_model,
    training_run,
):
    def operation():
        db_session.execute(
            delete(TrainingRun).where(
                TrainingRun.id == training_run.id
            )
        )

    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        operation,
    )

    assert db_session.get(
        TrainingRun,
        training_run.id,
    ) is not None

    assert db_session.get(
        RegisteredModel,
        registered_model.id,
    ) is not None


def test_restrict_experiment_deletion_with_model(
    db_session,
    registered_model,
    experiment,
    training_run,
):
    def operation():
        db_session.execute(
            delete(Experiment).where(
                Experiment.id == experiment.id
            )
        )

    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        operation,
    )

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is not None

    assert db_session.get(
        TrainingRun,
        training_run.id,
    ) is not None

    assert db_session.get(
        RegisteredModel,
        registered_model.id,
    ) is not None


def test_delete_model_preserves_training_history(
    db_session,
    registered_model,
    training_run,
    experiment,
):
    model_id = registered_model.id
    run_id = training_run.id
    experiment_id = experiment.id

    db_session.delete(registered_model)
    db_session.flush()
    db_session.expire_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_run is not None
    assert stored_run.status == "succeeded"
    assert stored_run.best_cv_score == 0.95

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is not None


def test_training_run_deletion_after_model_removal(
    db_session,
    registered_model,
    training_run,
    experiment,
):
    model_id = registered_model.id
    run_id = training_run.id
    experiment_id = experiment.id

    db_session.delete(registered_model)
    db_session.flush()

    db_session.delete(training_run)
    db_session.flush()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert db_session.get(
        TrainingRun,
        run_id,
    ) is None

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is not None


def test_experiment_deletion_after_model_removal(
    db_session,
    registered_model,
    training_run,
    experiment,
    dataset,
):
    model_id = registered_model.id
    run_id = training_run.id
    experiment_id = experiment.id
    dataset_id = dataset.id

    db_session.delete(registered_model)
    db_session.flush()

    db_session.execute(
        delete(Experiment).where(
            Experiment.id == experiment_id
        )
    )

    db_session.expunge_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert db_session.get(
        TrainingRun,
        run_id,
    ) is None

    assert db_session.get(
        Experiment,
        experiment_id,
    ) is None

    assert db_session.get(
        Dataset,
        dataset_id,
    ) is not None


# ============================================================
# Transaction recovery
# ============================================================


def test_valid_registration_after_check_violation(
    db_session,
    make_registered_model,
):
    assert_constraint_violation(
        db_session,
        "ck_registered_models_positive_version",
        lambda: make_registered_model(
            version=0,
        ),
    )

    model = make_registered_model(
        version=1,
    )

    db_session.refresh(model)

    assert model.version == 1
    assert model.id is not None


def test_valid_registration_after_unique_violation(
    db_session,
    registered_model,
    make_run,
    make_registered_model,
):
    second_run = make_run()

    assert_constraint_violation(
        db_session,
        "uq_registered_models_experiment_version",
        lambda: make_registered_model(
            run=second_run,
            version=1,
        ),
    )

    second_model = make_registered_model(
        run=second_run,
        version=2,
    )

    db_session.refresh(second_model)

    assert registered_model.version == 1
    assert second_model.version == 2


def test_valid_registration_after_foreign_key_violation(
    db_session,
    make_registered_model,
):
    assert_constraint_violation(
        db_session,
        "fk_registered_models_training_run_experiment",
        lambda: make_registered_model(
            training_run_id=uuid.uuid4(),
        ),
    )

    model = make_registered_model()

    db_session.refresh(model)

    assert model.id is not None
    assert model.version == 1
