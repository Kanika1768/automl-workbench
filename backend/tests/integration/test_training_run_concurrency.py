
from sqlalchemy.exc import OperationalError
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier
from uuid import uuid4

import pytest

from sqlalchemy import select, delete, text
from sqlalchemy.orm import Session
from sklearn.datasets import load_iris

from app.config import get_settings

from app.models import (
    User,
    Dataset,
    Experiment,
    TrainingRun,
    RegisteredModel,
)
from app.schemas.experiment import (
    ExperimentCreateRequest,
)
from app.utils.model_storage import (
    verify_model_artifact,
)

from app.schemas.training import ExperimentConfig

from app.services.dataset import create_dataset

from app.services.experiment import (
    create_experiment,
    delete_experiment,
    ExperimentHasActiveRunError,
)


from app.services.training_run import (
    create_running_training_run,
    complete_training_run,
    fail_training_run,
    execute_training_run,
    get_training_run,
    TrainingRunConflictError,
    TrainingRunPersistenceError,
)
from app.services.registered_model import (
    allocate_model_version,
)


from app.ml_engine.trainer import (
    train_classification_model,
)


pytestmark = pytest.mark.integration


# ============================================================
# Independent database session helpers
# ============================================================


def make_session(engine):
    return Session(
        bind=engine,
        autoflush=False,
        expire_on_commit=False,
    )


def configure_transaction(db):
    db.execute(
        text("SET LOCAL lock_timeout = '5s'")
    )

    db.execute(
        text("SET LOCAL statement_timeout = '15s'")
    )


# ============================================================
# Committed concurrency test fixtures
# ============================================================


@pytest.fixture
def committed_workspace(test_engine, tmp_path):
    settings = get_settings().model_copy(
        update={
            "dataset_storage_dir": tmp_path / "datasets",
            "model_storage_dir": tmp_path / "models",
        }
    )

    user_id = uuid4()

    try:
        with make_session(test_engine) as db:
            database_name = db.scalar(
                text("SELECT current_database()")
            )

            assert database_name == "automl_workbench_test"

            user = User(
                id=user_id,
                full_name="Training Concurrency Test User",
                email=f"{uuid4().hex}@example.com",
                hashed_password="test-only-password-hash",
                is_active=True,
            )

            db.add(user)
            db.commit()

            dataframe = load_iris(
                as_frame=True
            ).frame

            dataset = create_dataset(
                db=db,
                user_id=user_id,
                source=BytesIO(
                    dataframe.to_csv(
                        index=False
                    ).encode("utf-8")
                ),
                original_filename="concurrency_iris.csv",
                settings=settings,
            )

            configuration = ExperimentConfig.model_validate({
                "data_preparation": {
                    "feature_selection": {
                        "target_column": "target",
                    },
                },
            })

            experiment_ids = []

            for index in range(2):
                experiment = create_experiment(
                    db=db,
                    user_id=user_id,
                    request=ExperimentCreateRequest(
                        dataset_id=dataset.id,
                        name=f"Concurrency Experiment {index + 1}",
                        configuration=configuration,
                    ),
                )

                experiment_ids.append(
                    experiment.id
                )

        yield {
            "user_id": user_id,
            "dataset_id": dataset.id,
            "experiment_ids": experiment_ids,
            "settings": settings,
        }

    finally:
        with make_session(test_engine) as db:
            owned_datasets = select(
                Dataset.id
            ).where(
                Dataset.user_id == user_id
            )

            owned_experiments = select(
                Experiment.id
            ).where(
                Experiment.dataset_id.in_(
                    owned_datasets
                )
            )
            db.execute(
                delete(RegisteredModel).where(
                    RegisteredModel.experiment_id.in_(
                        owned_experiments
                    )
                )
            )
            db.execute(
                delete(TrainingRun).where(
                    TrainingRun.experiment_id.in_(
                        owned_experiments
                    )
                )
            )

            db.execute(
                delete(Experiment).where(
                    Experiment.dataset_id.in_(
                        owned_datasets
                    )
                )
            )

            db.execute(
                delete(Dataset).where(
                    Dataset.user_id == user_id
                )
            )

            db.execute(
                delete(User).where(
                    User.id == user_id
                )
            )

            db.commit()

# ============================================================
# Concurrent training run creation
# ============================================================


def test_simultaneous_requests_for_same_experiment(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]

    experiment_id = (
        committed_workspace["experiment_ids"][0]
    )

    barrier = Barrier(2, timeout=15)

    def worker():
        with make_session(test_engine) as db:
            configure_transaction(db)

            barrier.wait()

            try:
                context = create_running_training_run(
                    db=db,
                    user_id=user_id,
                    experiment_id=experiment_id,
                )

                return "created", context.run_id

            except TrainingRunConflictError:
                return "conflict", None

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(worker)
        second = executor.submit(worker)

        results = [
            first.result(timeout=30),
            second.result(timeout=30),
        ]

    outcomes = [
        result[0] for result in results
    ]

    assert outcomes.count("created") == 1
    assert outcomes.count("conflict") == 1

    created_id = next(
        run_id
        for outcome, run_id in results
        if outcome == "created"
    )

    with make_session(test_engine) as db:
        runs = db.scalars(
            select(TrainingRun).where(
                TrainingRun.experiment_id
                == experiment_id
            )
        ).all()

        assert len(runs) == 1
        assert runs[0].id == created_id
        assert runs[0].status == "running"


def test_simultaneous_requests_for_different_experiments(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]

    experiment_ids = (
        committed_workspace["experiment_ids"]
    )

    barrier = Barrier(2, timeout=15)

    def worker(experiment_id):
        with make_session(test_engine) as db:
            configure_transaction(db)

            barrier.wait()

            context = create_running_training_run(
                db=db,
                user_id=user_id,
                experiment_id=experiment_id,
            )

            return context.run_id

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(
            worker,
            experiment_ids[0],
        )

        second = executor.submit(
            worker,
            experiment_ids[1],
        )

        run_ids = [
            first.result(timeout=30),
            second.result(timeout=30),
        ]

    assert run_ids[0] != run_ids[1]

    with make_session(test_engine) as db:
        runs = db.scalars(
            select(TrainingRun).where(
                TrainingRun.id.in_(run_ids)
            )
        ).all()

        assert len(runs) == 2

        assert all(
            run.status == "running"
            for run in runs
        )

        assert {
            run.experiment_id for run in runs
        } == set(experiment_ids)

# ============================================================
# Cross-session visibility and lifecycle protection
# ============================================================


def test_running_state_visible_to_independent_session(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]
    experiment_id = committed_workspace["experiment_ids"][0]

    with make_session(test_engine) as first_db:
        context = create_running_training_run(
            db=first_db,
            user_id=user_id,
            experiment_id=experiment_id,
        )

        assert not first_db.in_transaction()

        with make_session(test_engine) as second_db:
            response = get_training_run(
                db=second_db,
                user_id=user_id,
                experiment_id=experiment_id,
                run_id=context.run_id,
            )

            assert response.status == "running"
            assert response.started_at is not None
            assert response.completed_at is None


def test_independent_session_cannot_delete_active_experiment(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]
    experiment_id = committed_workspace["experiment_ids"][0]

    with make_session(test_engine) as first_db:
        context = create_running_training_run(
            db=first_db,
            user_id=user_id,
            experiment_id=experiment_id,
        )

        with make_session(test_engine) as second_db:
            configure_transaction(second_db)

            with pytest.raises(
                ExperimentHasActiveRunError
            ):
                delete_experiment(
                    db=second_db,
                    user_id=user_id,
                    experiment_id=experiment_id,
                )

        with make_session(test_engine) as verification_db:
            stored = verification_db.get(
                TrainingRun,
                context.run_id,
            )

            assert stored is not None
            assert stored.status == "running"

            assert verification_db.get(
                Experiment,
                experiment_id,
            ) is not None


def test_failed_run_releases_cross_session_restriction(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]
    experiment_id = committed_workspace["experiment_ids"][0]

    with make_session(test_engine) as first_db:
        context = create_running_training_run(
            db=first_db,
            user_id=user_id,
            experiment_id=experiment_id,
        )

        fail_training_run(
            db=first_db,
            context=context,
            error_message="Concurrency test failure.",
        )

        with make_session(test_engine) as second_db:
            new_context = create_running_training_run(
                db=second_db,
                user_id=user_id,
                experiment_id=experiment_id,
            )

            assert new_context.run_id != context.run_id

    with make_session(test_engine) as db:
        previous = db.get(
            TrainingRun,
            context.run_id,
        )

        current = db.get(
            TrainingRun,
            new_context.run_id,
        )

        assert previous.status == "failed"
        assert current.status == "running"


def test_training_executes_without_open_db_transaction(
    test_engine,
    committed_workspace,
    monkeypatch,
):
    user_id = committed_workspace["user_id"]
    experiment_id = committed_workspace["experiment_ids"][0]
    settings = committed_workspace["settings"]

    with make_session(test_engine) as execution_db:

        def verified_trainer(dataframe, config):
            assert not execution_db.in_transaction()

            with make_session(test_engine) as observer_db:
                active = observer_db.scalar(
                    select(TrainingRun).where(
                        TrainingRun.experiment_id
                        == experiment_id,
                        TrainingRun.status == "running",
                    )
                )

                assert active is not None

            result = train_classification_model(
                dataframe=dataframe,
                config=config,
            )

            assert not execution_db.in_transaction()

            return result

        monkeypatch.setattr(
            "app.services.training_run.train_classification_model",
            verified_trainer,
        )

        response = execute_training_run(
            db=execution_db,
            user_id=user_id,
            experiment_id=experiment_id,
            settings=settings,
        )

        assert response.status == "succeeded"
        assert not execution_db.in_transaction()

    with make_session(test_engine) as db:
        stored = db.get(
            TrainingRun,
            response.id,
        )

        assert stored.status == "succeeded"

        new_context = create_running_training_run(
            db=db,
            user_id=user_id,
            experiment_id=experiment_id,
        )

        assert new_context.run_id != response.id


# ============================================================
# Database commit failure and uncertain commit outcome
# ============================================================


@pytest.mark.parametrize(
    "commit_applied,expected_status",
    [
        (False, "running"),
        (True, "succeeded"),
    ],
)
def test_training_finalization_commit_failure(
    test_engine,
    committed_workspace,
    monkeypatch,
    commit_applied,
    expected_status,
):
    user_id = committed_workspace["user_id"]
    experiment_id = committed_workspace["experiment_ids"][0]
    settings = committed_workspace["settings"]

    with make_session(test_engine) as execution_db:

        original_commit = execution_db.commit
        commit_attempts = []

        def simulated_commit():
            commit_attempts.append(True)

            # Allow the initial running state to be committed.
            if len(commit_attempts) == 1:
                return original_commit()

            # Simulate a failure during finalization.
            if len(commit_attempts) == 2:

                if commit_applied:
                    original_commit()

                raise OperationalError(
                    None,
                    None,
                    RuntimeError(
                        "Simulated database commit failure."
                    ),
                )

            # Any additional commit is unexpected.
            raise AssertionError(
                "Unexpected additional commit attempt."
            )

        monkeypatch.setattr(
            execution_db,
            "commit",
            simulated_commit,
        )

        with pytest.raises(
            TrainingRunPersistenceError
        ):
            execute_training_run(
                db=execution_db,
                user_id=user_id,
                experiment_id=experiment_id,
                settings=settings,
            )

        assert len(commit_attempts) == 2

        assert not execution_db.in_transaction()

    # Verify the actual committed state using
    # an independent PostgreSQL connection.

    with make_session(test_engine) as verification_db:

        runs = verification_db.scalars(
            select(TrainingRun).where(
                TrainingRun.experiment_id
                == experiment_id
            )
        ).all()

        assert len(runs) == 1

        stored = runs[0]

        assert stored.status == expected_status

        assert stored.error_message is None

        if commit_applied:
            assert stored.best_model_name is not None
            assert stored.best_cv_score is not None
            assert stored.selection_result is not None
            assert stored.evaluation_result is not None
            assert stored.training_metadata is not None
            assert stored.completed_at is not None

        else:
            assert stored.best_model_name is None
            assert stored.best_cv_score is None
            assert stored.selection_result is None
            assert stored.evaluation_result is None
            assert stored.training_metadata is None
            assert stored.completed_at is None

        models = verification_db.scalars(
            select(RegisteredModel).where(
                RegisteredModel.experiment_id
                == experiment_id
            )
        ).all()

        stored_experiment = verification_db.get(
            Experiment,
            experiment_id,
        )

        assert stored_experiment is not None

        artifact_files = list(
            settings.model_storage_path.glob("*.joblib")
        )

        # Preserve the artifact when the commit outcome
        # cannot be confirmed.
        assert len(artifact_files) == 1

        assert artifact_files[0].stat().st_size > 0

        if commit_applied:
            assert len(models) == 1

            model = models[0]

            assert model.training_run_id == stored.id

            assert model.version == 1

            assert stored_experiment.last_model_version == 1

            assert artifact_files[0].name == (
                model.artifact_filename
            )

            assert artifact_files[0].stat().st_size == (
                model.artifact_size_bytes
            )

            verify_model_artifact(
                artifact_filename=model.artifact_filename,
                artifact_size_bytes=model.artifact_size_bytes,
                artifact_checksum=model.artifact_checksum,
                settings=settings,
            )

        else:
            assert models == []

            assert stored_experiment.last_model_version == 0


# ============================================================
# Concurrent model version allocation
# ============================================================


def test_concurrent_model_version_allocation(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]

    experiment_id = (
        committed_workspace["experiment_ids"][0]
    )

    barrier = Barrier(2, timeout=15)

    def worker():
        with make_session(test_engine) as db:
            configure_transaction(db)

            barrier.wait()

            version = allocate_model_version(
                db=db,
                user_id=user_id,
                experiment_id=experiment_id,
            )

            db.commit()

            return version

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(worker)
        second = executor.submit(worker)

        versions = [
            first.result(timeout=30),
            second.result(timeout=30),
        ]

    assert sorted(versions) == [1, 2]

    assert len(set(versions)) == 2

    with make_session(test_engine) as db:
        experiment = db.get(
            Experiment,
            experiment_id,
        )

        assert experiment is not None

        assert experiment.last_model_version == 2

def test_concurrent_version_allocation_across_experiments(
    test_engine,
    committed_workspace,
):
    user_id = committed_workspace["user_id"]

    experiment_ids = (
        committed_workspace["experiment_ids"]
    )

    barrier = Barrier(2, timeout=15)

    def worker(experiment_id):
        with make_session(test_engine) as db:
            configure_transaction(db)

            barrier.wait()

            version = allocate_model_version(
                db=db,
                user_id=user_id,
                experiment_id=experiment_id,
            )

            db.commit()

            return experiment_id, version

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(
            worker,
            experiment_ids[0],
        )

        second = executor.submit(
            worker,
            experiment_ids[1],
        )

        results = [
            first.result(timeout=30),
            second.result(timeout=30),
        ]

    assert dict(results) == {
        experiment_ids[0]: 1,
        experiment_ids[1]: 1,
    }

    with make_session(test_engine) as db:
        for experiment_id in experiment_ids:
            experiment = db.get(
                Experiment,
                experiment_id,
            )

            assert experiment is not None

            assert experiment.last_model_version == 1
