
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from io import BytesIO
from uuid import uuid4

import pytest

from sqlalchemy import select, text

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

from app.services.dataset import (
    create_dataset,
    delete_dataset,
    DatasetNotFoundError,
    DatasetInUseError,
)

from app.services.experiment import (
    create_experiment,
    get_owned_experiment,
    get_experiment,
    list_experiments,
    update_experiment,
    delete_experiment,
    has_active_training_run,
    ExperimentNotFoundError,
    InvalidExperimentConfigurationError,
    ExperimentHasActiveRunError,
)


pytestmark = pytest.mark.integration


# ============================================================
# Fixtures and helpers
# ============================================================


def make_config(
    target="target",
    excluded=(),
    metric="f1_macro",
):
    return ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": target,
                "excluded_columns": excluded,
            },
        },
        "training": {
            "selection_metric": metric,
        },
    })


@pytest.fixture
def make_user(db_session):
    def factory():
        user = User(
            full_name="Experiment Service Test User",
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


@pytest.fixture
def settings(tmp_path):
    return get_settings().model_copy(
        update={
            "dataset_storage_dir": tmp_path,
        }
    )


@pytest.fixture
def make_dataset(db_session, settings):
    def factory(user_id):
        source = BytesIO(
            b"age,income,target\n"
            b"25,30000,0\n"
            b"35,50000,1\n"
            b"45,70000,1\n"
            b"22,25000,0\n"
        )

        return create_dataset(
            db=db_session,
            user_id=user_id,
            source=source,
            original_filename="training.csv",
            settings=settings,
        )

    return factory


@pytest.fixture
def dataset(owner, make_dataset):
    return make_dataset(owner.id)


@pytest.fixture
def foreign_dataset(other_user, make_dataset):
    return make_dataset(other_user.id)


@pytest.fixture
def request_payload(dataset):
    return ExperimentCreateRequest(
        dataset_id=dataset.id,
        name="Classification Experiment",
        description="Experiment service integration test.",
        configuration=make_config(),
    )


@pytest.fixture
def experiment(db_session, owner, request_payload):
    return create_experiment(
        db=db_session,
        user_id=owner.id,
        request=request_payload,
    )


@pytest.fixture
def make_run(db_session, experiment, dataset):
    def factory(status="pending"):
        stored = db_session.get(
            Experiment,
            experiment.id,
        )

        now = datetime.now(timezone.utc)

        values = {
            "experiment_id": experiment.id,
            "status": status,
            "configuration_snapshot": deepcopy(
                stored.configuration
            ),
            "dataset_checksum": dataset.sha256_checksum,
            "environment_metadata": {
                "python": "3.11",
                "scikit_learn": "test-version",
            },
            "created_at": now,
        }

        if status == "running":
            values["started_at"] = now

        elif status == "failed":
            values.update(
                started_at=now,
                completed_at=now + timedelta(seconds=1),
                error_message="Test training failure.",
            )

        elif status == "succeeded":
            values.update(
                started_at=now,
                completed_at=now + timedelta(seconds=1),
                best_model_name="random_forest",
                best_cv_score=0.95,
                selection_result={"test": True},
                evaluation_result={"test": True},
                training_metadata={"test": True},
            )

        run = TrainingRun(**values)

        db_session.add(run)
        db_session.flush()
        db_session.commit()

        return run

    return factory


# ============================================================
# Experiment creation
# ============================================================


def test_create_experiment(
    db_session,
    owner,
    request_payload,
):
    result = create_experiment(
        db_session,
        owner.id,
        request_payload,
    )

    stored = db_session.get(
        Experiment,
        result.id,
    )

    assert stored is not None
    assert stored.dataset_id == request_payload.dataset_id
    assert stored.name == request_payload.name
    assert stored.description == request_payload.description


def test_complete_configuration_persistence(
    db_session,
    experiment,
):
    db_session.expire_all()

    stored = db_session.get(
        Experiment,
        experiment.id,
    )

    assert stored.configuration == make_config().model_dump(
        mode="json"
    )

    assert len(
        stored.configuration["training"]["selected_models"]
    ) == 5

    assert "hyperparameters" in stored.configuration["training"]
    assert "preprocessing" in stored.configuration[
        "data_preparation"
    ]


def test_create_without_description(
    db_session,
    owner,
    dataset,
):
    result = create_experiment(
        db_session,
        owner.id,
        ExperimentCreateRequest(
            dataset_id=dataset.id,
            name="No Description",
            configuration=make_config(),
        ),
    )

    assert result.description is None


def test_create_with_feature_exclusion(
    db_session,
    owner,
    dataset,
):
    result = create_experiment(
        db_session,
        owner.id,
        ExperimentCreateRequest(
            dataset_id=dataset.id,
            name="Feature Exclusion",
            configuration=make_config(
                excluded=["income"]
            ),
        ),
    )

    assert (
        result.configuration
        .data_preparation
        .feature_selection
        .excluded_columns
        == ("income",)
    )


def test_create_with_missing_dataset(
    db_session,
    owner,
):
    request = ExperimentCreateRequest(
        dataset_id=uuid4(),
        name="Missing Dataset",
        configuration=make_config(),
    )

    with pytest.raises(DatasetNotFoundError):
        create_experiment(
            db_session,
            owner.id,
            request,
        )


def test_create_with_foreign_dataset(
    db_session,
    owner,
    foreign_dataset,
):
    request = ExperimentCreateRequest(
        dataset_id=foreign_dataset.id,
        name="Unauthorized Experiment",
        configuration=make_config(),
    )

    with pytest.raises(DatasetNotFoundError):
        create_experiment(
            db_session,
            owner.id,
            request,
        )

    assert list_experiments(
        db_session,
        owner.id,
    ).total == 0


@pytest.mark.parametrize(
    "target,excluded",
    [
        ("unknown", ()),
        ("Target", ()),
        ("target", ("unknown",)),
        ("target", ("age", "income")),
    ],
)
def test_reject_invalid_configuration(
    db_session,
    owner,
    dataset,
    target,
    excluded,
):
    request = ExperimentCreateRequest(
        dataset_id=dataset.id,
        name="Invalid Configuration",
        configuration=make_config(
            target=target,
            excluded=excluded,
        ),
    )

    with pytest.raises(
        InvalidExperimentConfigurationError
    ):
        create_experiment(
            db_session,
            owner.id,
            request,
        )

    assert list_experiments(
        db_session,
        owner.id,
    ).total == 0

    assert db_session.scalar(
        text("SELECT 1")
    ) == 1


# ============================================================
# Experiment retrieval and ownership
# ============================================================


def test_get_experiment(
    db_session,
    owner,
    experiment,
):
    result = get_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    assert result == experiment


@pytest.mark.parametrize("lock", [False, True])
def test_get_owned_experiment(
    db_session,
    owner,
    experiment,
    lock,
):
    result = get_owned_experiment(
        db_session,
        owner.id,
        experiment.id,
        lock=lock,
    )

    assert isinstance(result, Experiment)
    assert result.id == experiment.id


def test_get_missing_experiment(
    db_session,
    owner,
):
    with pytest.raises(ExperimentNotFoundError):
        get_experiment(
            db_session,
            owner.id,
            uuid4(),
        )


def test_get_foreign_experiment(
    db_session,
    other_user,
    experiment,
):
    with pytest.raises(ExperimentNotFoundError):
        get_experiment(
            db_session,
            other_user.id,
            experiment.id,
        )


# ============================================================
# Experiment pagination
# ============================================================


def test_list_empty_experiments(
    db_session,
    owner,
):
    result = list_experiments(
        db_session,
        owner.id,
    )

    assert result.total == 0
    assert result.experiments == []


def test_list_only_owned_experiments(
    db_session,
    owner,
    other_user,
    experiment,
    foreign_dataset,
):
    foreign = create_experiment(
        db_session,
        other_user.id,
        ExperimentCreateRequest(
            dataset_id=foreign_dataset.id,
            name="Foreign Experiment",
            configuration=make_config(),
        ),
    )

    result = list_experiments(
        db_session,
        owner.id,
    )

    assert result.total == 1
    assert result.experiments[0].id == experiment.id

    assert foreign.id not in {
        item.id for item in result.experiments
    }


def test_list_across_multiple_datasets(
    db_session,
    owner,
    experiment,
    make_dataset,
):
    second_dataset = make_dataset(owner.id)

    second = create_experiment(
        db_session,
        owner.id,
        ExperimentCreateRequest(
            dataset_id=second_dataset.id,
            name="Second Dataset Experiment",
            configuration=make_config(),
        ),
    )

    result = list_experiments(
        db_session,
        owner.id,
    )

    assert result.total == 2

    assert {
        item.id for item in result.experiments
    } == {
        experiment.id,
        second.id,
    }


def test_experiment_pagination(
    db_session,
    owner,
    dataset,
):
    created = []

    for index in range(5):
        result = create_experiment(
            db_session,
            owner.id,
            ExperimentCreateRequest(
                dataset_id=dataset.id,
                name=f"Experiment {index}",
                configuration=make_config(),
            ),
        )

        created.append(result)

    first = list_experiments(
        db_session,
        owner.id,
        limit=2,
        offset=0,
    )

    second = list_experiments(
        db_session,
        owner.id,
        limit=2,
        offset=2,
    )

    third = list_experiments(
        db_session,
        owner.id,
        limit=2,
        offset=4,
    )

    assert first.total == 5
    assert second.total == 5
    assert third.total == 5

    assert len(first.experiments) == 2
    assert len(second.experiments) == 2
    assert len(third.experiments) == 1

    combined = (
        first.experiments
        + second.experiments
        + third.experiments
    )

    expected = sorted(
        created,
        key=lambda item: (item.created_at, item.id),
        reverse=True,
    )

    assert [
        item.id for item in combined
    ] == [
        item.id for item in expected
    ]


def test_offset_beyond_total(
    db_session,
    owner,
    experiment,
):
    result = list_experiments(
        db_session,
        owner.id,
        limit=20,
        offset=100,
    )

    assert result.total == 1
    assert result.experiments == []


@pytest.mark.parametrize(
    "limit,offset",
    [
        (0, 0),
        (-1, 0),
        (101, 0),
        (20, -1),
    ],
)
def test_reject_invalid_pagination(
    db_session,
    owner,
    limit,
    offset,
):
    with pytest.raises(ValueError):
        list_experiments(
            db_session,
            owner.id,
            limit=limit,
            offset=offset,
        )


# ============================================================
# Experiment updates
# ============================================================


def test_update_experiment_name(
    db_session,
    owner,
    experiment,
):
    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            name="Updated Experiment",
        ),
    )

    assert updated.name == "Updated Experiment"
    assert updated.description == experiment.description
    assert updated.configuration == experiment.configuration
    assert updated.created_at == experiment.created_at
    assert updated.updated_at >= experiment.updated_at


def test_update_description(
    db_session,
    owner,
    experiment,
):
    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            description="Updated description",
        ),
    )

    assert updated.description == "Updated description"
    assert updated.name == experiment.name


def test_remove_description(
    db_session,
    owner,
    experiment,
):
    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            description=None,
        ),
    )

    assert updated.description is None


def test_replace_complete_configuration(
    db_session,
    owner,
    experiment,
):
    configuration = make_config(
        excluded=["income"],
        metric="accuracy",
    )

    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            configuration=configuration,
        ),
    )

    db_session.expire_all()

    stored = db_session.get(
        Experiment,
        experiment.id,
    )

    assert updated.configuration == configuration

    assert stored.configuration == configuration.model_dump(
        mode="json"
    )

    assert updated.dataset_id == experiment.dataset_id


def test_update_multiple_fields(
    db_session,
    owner,
    experiment,
):
    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            name="New Name",
            description=None,
            configuration=make_config(
                metric="accuracy"
            ),
        ),
    )

    assert updated.name == "New Name"
    assert updated.description is None
    assert updated.configuration.training.selection_metric == (
        "accuracy"
    )


def test_noop_update_preserves_timestamp(
    db_session,
    owner,
    experiment,
):
    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            name=experiment.name,
        ),
    )

    assert updated.updated_at == experiment.updated_at


@pytest.mark.parametrize(
    "target,excluded",
    [
        ("unknown", ()),
        ("target", ("unknown",)),
        ("target", ("age", "income")),
    ],
)
def test_invalid_update_preserves_original(
    db_session,
    owner,
    experiment,
    target,
    excluded,
):
    with pytest.raises(
        InvalidExperimentConfigurationError
    ):
        update_experiment(
            db_session,
            owner.id,
            experiment.id,
            ExperimentUpdateRequest(
                name="Should Not Persist",
                configuration=make_config(
                    target=target,
                    excluded=excluded,
                ),
            ),
        )

    stored = get_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    assert stored == experiment


def test_update_foreign_experiment(
    db_session,
    owner,
    other_user,
    experiment,
):
    with pytest.raises(ExperimentNotFoundError):
        update_experiment(
            db_session,
            other_user.id,
            experiment.id,
            ExperimentUpdateRequest(
                name="Unauthorized Update",
            ),
        )

    assert get_experiment(
        db_session,
        owner.id,
        experiment.id,
    ) == experiment


def test_update_missing_experiment(
    db_session,
    owner,
):
    with pytest.raises(ExperimentNotFoundError):
        update_experiment(
            db_session,
            owner.id,
            uuid4(),
            ExperimentUpdateRequest(
                name="Missing Experiment",
            ),
        )


# ============================================================
# Historical snapshot integrity
# ============================================================


@pytest.mark.parametrize(
    "status",
    ["pending", "running", "failed", "succeeded"],
)
def test_update_preserves_training_snapshot(
    db_session,
    owner,
    experiment,
    make_run,
    status,
):
    run = make_run(status=status)

    run_id = run.id

    original_snapshot = deepcopy(
        run.configuration_snapshot
    )

    original_selection = deepcopy(
        run.selection_result
    )

    original_evaluation = deepcopy(
        run.evaluation_result
    )

    updated = update_experiment(
        db_session,
        owner.id,
        experiment.id,
        ExperimentUpdateRequest(
            configuration=make_config(
                metric="accuracy",
                excluded=["income"],
            ),
        ),
    )

    db_session.expire_all()

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_run.configuration_snapshot == (
        original_snapshot
    )

    assert stored_run.selection_result == original_selection
    assert stored_run.evaluation_result == original_evaluation
    assert stored_run.status == status

    assert updated.configuration.model_dump(
        mode="json"
    ) != original_snapshot


# ============================================================
# Active training run detection
# ============================================================


def test_no_active_training_run(
    db_session,
    experiment,
):
    assert has_active_training_run(
        db_session,
        experiment.id,
    ) is False


@pytest.mark.parametrize(
    "status,expected",
    [
        ("pending", True),
        ("running", True),
        ("failed", False),
        ("succeeded", False),
    ],
)
def test_active_training_run_detection(
    db_session,
    experiment,
    make_run,
    status,
    expected,
):
    make_run(status=status)

    assert has_active_training_run(
        db_session,
        experiment.id,
    ) is expected


# ============================================================
# Experiment deletion
# ============================================================


def test_delete_experiment(
    db_session,
    owner,
    experiment,
):
    delete_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    db_session.expire_all()

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is None

    assert db_session.get(
        Dataset,
        experiment.dataset_id,
    ) is not None


def test_delete_missing_experiment(
    db_session,
    owner,
):
    with pytest.raises(ExperimentNotFoundError):
        delete_experiment(
            db_session,
            owner.id,
            uuid4(),
        )


def test_delete_foreign_experiment(
    db_session,
    owner,
    other_user,
    experiment,
):
    with pytest.raises(ExperimentNotFoundError):
        delete_experiment(
            db_session,
            other_user.id,
            experiment.id,
        )

    assert get_experiment(
        db_session,
        owner.id,
        experiment.id,
    ).id == experiment.id


@pytest.mark.parametrize(
    "status",
    ["pending", "running"],
)
def test_reject_deletion_with_active_run(
    db_session,
    owner,
    experiment,
    make_run,
    status,
):
    run = make_run(status=status)

    run_id = run.id

    with pytest.raises(ExperimentHasActiveRunError):
        delete_experiment(
            db_session,
            owner.id,
            experiment.id,
        )

    db_session.expire_all()

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is not None

    assert db_session.get(
        TrainingRun,
        run_id,
    ).status == status

    assert db_session.scalar(
        text("SELECT 1")
    ) == 1


@pytest.mark.parametrize(
    "status",
    ["failed", "succeeded"],
)
def test_delete_experiment_cascades_completed_runs(
    db_session,
    owner,
    experiment,
    make_run,
    status,
):
    first = make_run(status=status)
    second = make_run(status=status)

    run_ids = [first.id, second.id]

    delete_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    db_session.expire_all()

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is None

    remaining = db_session.scalars(
        select(TrainingRun).where(
            TrainingRun.id.in_(run_ids)
        )
    ).all()

    assert remaining == []


# ============================================================
# Dataset deletion protection
# ============================================================


def test_reject_referenced_dataset_deletion(
    db_session,
    owner,
    dataset,
    experiment,
    settings,
):
    stored = db_session.get(
        Dataset,
        dataset.id,
    )

    file_path = (
        settings.dataset_storage_path
        / stored.storage_filename
    )

    original_content = file_path.read_bytes()

    with pytest.raises(DatasetInUseError):
        delete_dataset(
            db_session,
            owner.id,
            dataset.id,
            settings,
        )

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset.id,
    ) is not None

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is not None

    assert file_path.is_file()
    assert file_path.read_bytes() == original_content


def test_delete_dataset_after_experiment_removal(
    db_session,
    owner,
    dataset,
    experiment,
    settings,
):
    stored = db_session.get(
        Dataset,
        dataset.id,
    )

    file_path = (
        settings.dataset_storage_path
        / stored.storage_filename
    )

    delete_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    delete_dataset(
        db_session,
        owner.id,
        dataset.id,
        settings,
    )

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset.id,
    ) is None

    assert not file_path.exists()


def test_foreign_dataset_deletion_hides_conflict(
    db_session,
    other_user,
    dataset,
    experiment,
    settings,
):
    with pytest.raises(DatasetNotFoundError):
        delete_dataset(
            db_session,
            other_user.id,
            dataset.id,
            settings,
        )

    assert db_session.get(
        Dataset,
        dataset.id,
    ) is not None


def test_dataset_conflict_preserves_session_usability(
    db_session,
    owner,
    dataset,
    experiment,
    settings,
):
    with pytest.raises(DatasetInUseError):
        delete_dataset(
            db_session,
            owner.id,
            dataset.id,
            settings,
        )

    assert db_session.scalar(
        text("SELECT 1")
    ) == 1

    result = get_experiment(
        db_session,
        owner.id,
        experiment.id,
    )

    assert result.id == experiment.id


def test_dataset_foreign_key_conflict_fallback(
    db_session,
    owner,
    dataset,
    experiment,
    settings,
    monkeypatch,
):
    """Verify database protection if the precheck misses a reference."""

    stored = db_session.get(
        Dataset,
        dataset.id,
    )

    file_path = (
        settings.dataset_storage_path
        / stored.storage_filename
    )

    original_content = file_path.read_bytes()

    original_scalar = db_session.scalar

    def scalar_with_missed_reference(
        statement,
        *args,
        **kwargs,
    ):
        sql = str(statement).lower()

        if "exists" in sql and "experiments" in sql:
            return False

        return original_scalar(
            statement,
            *args,
            **kwargs,
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            db_session,
            "scalar",
            scalar_with_missed_reference,
        )

        with pytest.raises(DatasetInUseError) as error:
            delete_dataset(
                db_session,
                owner.id,
                dataset.id,
                settings,
            )

    from sqlalchemy.exc import IntegrityError

    assert isinstance(
        error.value.__cause__,
        IntegrityError,
    )

    assert (
        error.value.__cause__.orig.sqlstate
        == "23503"
    )

    assert (
        error.value.__cause__.orig.diag.constraint_name
        == "experiments_dataset_id_fkey"
    )

    db_session.expire_all()

    assert db_session.get(
        Dataset,
        dataset.id,
    ) is not None

    assert db_session.get(
        Experiment,
        experiment.id,
    ) is not None

    assert file_path.is_file()
    assert file_path.read_bytes() == original_content

    assert db_session.scalar(
        text("SELECT 1")
    ) == 1

