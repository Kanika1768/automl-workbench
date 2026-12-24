
"""Integration tests for model registry and artifact persistence."""

from dataclasses import replace
from uuid import uuid4

import numpy as np
import pytest

from sqlalchemy import func, select

from app.models import (
    Experiment,
    RegisteredModel,
    TrainingRun,
)

from app.services import registered_model as registry_service

from app.services.registered_model import (
    MAX_MODEL_VERSION,
    RegisteredModelNotFoundError,
    ModelRegistrationConflictError,
    InvalidModelRegistrationError,
    ModelVersionLimitError,
    ModelRegistryPersistenceError,
    allocate_model_version,
    get_owned_registered_model,
    get_registered_model,
    list_registered_models,
    delete_registered_model,
    prepare_model_artifact,
    register_trained_model,
    extract_model_class_labels,
)

from app.services.training_run import (
    create_running_training_run,
    complete_training_run,
    execute_training_run,
)

from app.utils.model_storage import (
    ModelStorageError,
    load_model_artifact,
    verify_model_artifact,
)

from test_training_run_service import (
    make_config,
    make_user,
    owner,
    other_user,
    settings,
    iris_dataframe,
    make_dataset,
    dataset,
    foreign_dataset,
    make_experiment,
    experiment,
    foreign_experiment,
    running_context,
    training_result,
    successful_run,
)


pytestmark = pytest.mark.integration


# ============================================================
# Model registry fixtures
# ============================================================


@pytest.fixture
def registered_model(db_session, successful_run):
    model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == successful_run.id
        )
    )

    assert model is not None

    return model


@pytest.fixture
def artifact_path(registered_model, settings):
    return (
        settings.model_storage_path
        / registered_model.artifact_filename
    )


@pytest.fixture
def loaded_pipeline(registered_model, settings):
    return load_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        settings=settings,
    )

# ============================================================
# Group A: Automatic registration and artifact persistence
# ============================================================


def test_successful_training_registers_model(
    db_session,
    experiment,
    successful_run,
    registered_model,
):
    assert successful_run.status == "succeeded"

    assert registered_model.id is not None

    assert (
        registered_model.training_run_id
        == successful_run.id
    )

    assert (
        registered_model.experiment_id
        == experiment.id
    )

    assert registered_model.version == 1

    assert registered_model.serialization_format == "joblib"

    assert registered_model.artifact_size_bytes > 0

    assert len(registered_model.artifact_checksum) == 64

    assert registered_model.created_at is not None

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.training_run_id
            == successful_run.id
        )
    )

    assert count == 1


def test_first_registration_updates_version_counter(
    db_session,
    experiment,
    registered_model,
):
    db_session.expire_all()

    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    assert stored_experiment.last_model_version == 1

    assert (
        stored_experiment.last_model_version
        == registered_model.version
    )


def test_registered_model_metadata_matches_training_run(
    db_session,
    owner,
    successful_run,
    registered_model,
):
    response = get_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=registered_model.id,
    )

    assert response.id == registered_model.id

    assert response.training_run_id == successful_run.id

    assert (
        response.model_name
        == successful_run.best_model_name
    )

    assert response.best_cv_score == pytest.approx(
        successful_run.best_cv_score
    )

    assert (
        response.selection_metric
        == successful_run.configuration_snapshot
        .training.selection_metric
    )

    assert (
        response.configuration_snapshot.model_dump(mode="json")
        == successful_run.configuration_snapshot.model_dump(mode="json")
    )

    assert (
        response.dataset_checksum
        == successful_run.dataset_checksum
    )

    assert (
        response.environment_metadata
        == successful_run.environment_metadata
    )

    assert (
        response.evaluation_result.model_dump(mode="json")
        == successful_run.evaluation_result.model_dump(mode="json")
    )

    assert (
        response.training_metadata.model_dump(mode="json")
        == successful_run.training_metadata.model_dump(mode="json")
    )


def test_registered_class_labels_match_fitted_pipeline(
    registered_model,
    training_result,
    successful_run,
):
    expected_labels = extract_model_class_labels(
        training_result.fitted_pipeline
    )

    assert registered_model.class_labels == expected_labels

    assert registered_model.class_labels == list(
        successful_run.evaluation_result.confusion_matrix.labels
    )

    assert len(registered_model.class_labels) == 3

# ============================================================
# Artifact persistence and integrity
# ============================================================


def test_registered_artifact_exists(
    registered_model,
    artifact_path,
):
    assert artifact_path.is_file()

    assert artifact_path.suffix == ".joblib"

    assert artifact_path.name == (
        registered_model.artifact_filename
    )

    assert artifact_path.stat().st_size == (
        registered_model.artifact_size_bytes
    )


def test_registered_artifact_checksum_is_valid(
    registered_model,
    settings,
):
    verify_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        settings=settings,
    )


def test_corrupted_registered_artifact_is_rejected(
    registered_model,
    artifact_path,
    settings,
):
    original = artifact_path.read_bytes()

    corrupted = bytes([original[0] ^ 1]) + original[1:]

    assert len(corrupted) == len(original)

    artifact_path.write_bytes(corrupted)

    with pytest.raises(ModelStorageError):
        load_model_artifact(
            artifact_filename=registered_model.artifact_filename,
            artifact_size_bytes=registered_model.artifact_size_bytes,
            artifact_checksum=registered_model.artifact_checksum,
            settings=settings,
        )


def test_missing_registered_artifact_is_rejected(
    registered_model,
    artifact_path,
    settings,
):
    artifact_path.unlink()

    with pytest.raises(ModelStorageError):
        load_model_artifact(
            artifact_filename=registered_model.artifact_filename,
            artifact_size_bytes=registered_model.artifact_size_bytes,
            artifact_checksum=registered_model.artifact_checksum,
            settings=settings,
        )

# ============================================================
# Fitted pipeline persistence and prediction equivalence
# ============================================================


def test_registered_artifact_contains_complete_pipeline(
    loaded_pipeline,
    training_result,
):
    assert list(loaded_pipeline.named_steps) == [
        "preprocessor",
        "model",
    ]

    assert type(
        loaded_pipeline.named_steps["preprocessor"]
    ) is type(
        training_result.fitted_pipeline
        .named_steps["preprocessor"]
    )

    assert type(
        loaded_pipeline.named_steps["model"]
    ) is type(
        training_result.fitted_pipeline
        .named_steps["model"]
    )

    np.testing.assert_array_equal(
        loaded_pipeline.classes_,
        training_result.fitted_pipeline.classes_,
    )


def test_registered_pipeline_prediction_equivalence(
    loaded_pipeline,
    training_result,
    iris_dataframe,
):
    features = iris_dataframe.drop(columns=["target"])

    original_predictions = (
        training_result.fitted_pipeline.predict(features)
    )

    restored_predictions = loaded_pipeline.predict(features)

    np.testing.assert_array_equal(
        original_predictions,
        restored_predictions,
    )

    assert len(restored_predictions) == 150


def test_registered_pipeline_decision_score_equivalence(
    loaded_pipeline,
    training_result,
    iris_dataframe,
):
    features = iris_dataframe.drop(columns=["target"])

    original_pipeline = training_result.fitted_pipeline

    assert hasattr(original_pipeline, "decision_function")

    assert hasattr(loaded_pipeline, "decision_function")

    original_scores = original_pipeline.decision_function(
        features
    )

    restored_scores = loaded_pipeline.decision_function(
        features
    )

    np.testing.assert_allclose(
        original_scores,
        restored_scores,
        rtol=1e-12,
        atol=1e-12,
    )


def test_registered_pipeline_handles_missing_raw_features(
    loaded_pipeline,
    training_result,
    iris_dataframe,
):
    features = (
        iris_dataframe
        .drop(columns=["target"])
        .head(10)
        .copy(deep=True)
    )

    features.iloc[0, 0] = np.nan

    features.iloc[1, 1] = np.nan

    features.iloc[2, 2] = np.inf

    original_predictions = (
        training_result.fitted_pipeline.predict(features)
    )

    restored_predictions = loaded_pipeline.predict(features)

    np.testing.assert_array_equal(
        original_predictions,
        restored_predictions,
    )

    assert len(restored_predictions) == 10


# ============================================================
# Group B: Model versioning and lifecycle management
# ============================================================


def test_sequential_training_creates_new_model_version(
    db_session,
    owner,
    experiment,
    registered_model,
    settings,
):
    second_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert second_run.status == "succeeded"

    models = db_session.scalars(
        select(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
        .order_by(RegisteredModel.version)
    ).all()

    assert len(models) == 2

    assert [model.version for model in models] == [1, 2]

    assert models[0].id == registered_model.id

    assert models[1].training_run_id == second_run.id

    assert (
        models[0].artifact_filename
        != models[1].artifact_filename
    )

    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    assert stored_experiment.last_model_version == 2


def test_model_versions_are_independent_per_experiment(
    db_session,
    owner,
    dataset,
    experiment,
    registered_model,
    make_experiment,
    settings,
):
    another_experiment = make_experiment(
        owner.id,
        dataset.id,
        name="Independent Model Experiment",
    )

    another_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=another_experiment.id,
        settings=settings,
    )

    assert another_run.status == "succeeded"

    another_model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == another_run.id
        )
    )

    assert another_model is not None

    assert registered_model.version == 1

    assert another_model.version == 1

    assert (
        another_model.experiment_id
        != registered_model.experiment_id
    )

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 1

    assert db_session.get(
        Experiment,
        another_experiment.id,
    ).last_model_version == 1

def test_delete_registered_model_preserves_training_history(
    db_session,
    owner,
    experiment,
    successful_run,
    registered_model,
    artifact_path,
    settings,
):
    model_id = registered_model.id
    run_id = successful_run.id

    assert artifact_path.is_file()

    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=model_id,
        settings=settings,
    )

    db_session.expire_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert not artifact_path.exists()

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_run is not None

    assert stored_run.status == "succeeded"

    assert stored_run.evaluation_result is not None

    assert stored_run.training_metadata is not None

    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    assert stored_experiment.last_model_version == 1


def test_deleted_model_version_is_not_reused(
    db_session,
    owner,
    experiment,
    registered_model,
    settings,
):
    second_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert second_run.status == "succeeded"

    second_model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == second_run.id
        )
    )

    assert second_model is not None

    assert second_model.version == 2

    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=second_model.id,
        settings=settings,
    )

    third_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert third_run.status == "succeeded"

    models = db_session.scalars(
        select(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
        .order_by(RegisteredModel.version)
    ).all()

    assert [model.version for model in models] == [1, 3]

    assert models[1].training_run_id == third_run.id

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 3


def test_version_counter_survives_deletion_of_all_models(
    db_session,
    owner,
    experiment,
    registered_model,
    settings,
):
    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=registered_model.id,
        settings=settings,
    )

    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 0

    assert response.models == []

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 1

    new_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert new_run.status == "succeeded"

    new_model = db_session.scalar(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id
            == new_run.id
        )
    )

    assert new_model is not None

    assert new_model.version == 2

def test_duplicate_model_registration_is_rejected(
    db_session,
    owner,
    experiment,
    successful_run,
    registered_model,
    training_result,
    artifact_path,
):
    run = db_session.get(
        TrainingRun,
        successful_run.id,
    )

    from app.utils.model_storage import StoredModelArtifact

    artifact = StoredModelArtifact(
        artifact_filename=registered_model.artifact_filename,
        file_path=artifact_path,
        artifact_size_bytes=registered_model.artifact_size_bytes,
        artifact_checksum=registered_model.artifact_checksum,
        serialization_format=registered_model.serialization_format,
    )

    with pytest.raises(
        ModelRegistrationConflictError,
        match="already has",
    ):
        register_trained_model(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
            run=run,
            pipeline=training_result.fitted_pipeline,
            artifact=artifact,
        )

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.training_run_id
            == successful_run.id
        )
    )

    assert count == 1

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 1

    assert artifact_path.is_file()


def test_running_training_run_cannot_register_model(
    db_session,
    owner,
    experiment,
    running_context,
    training_result,
    settings,
):
    run = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    artifact = prepare_model_artifact(
        pipeline=training_result.fitted_pipeline,
        settings=settings,
    )

    try:
        with pytest.raises(
            InvalidModelRegistrationError,
            match="Only successful",
        ):
            register_trained_model(
                db=db_session,
                user_id=owner.id,
                experiment_id=experiment.id,
                run=run,
                pipeline=training_result.fitted_pipeline,
                artifact=artifact,
            )

        count = db_session.scalar(
            select(func.count())
            .select_from(RegisteredModel)
            .where(
                RegisteredModel.training_run_id
                == running_context.run_id
            )
        )

        assert count == 0

        assert db_session.get(
            Experiment,
            experiment.id,
        ).last_model_version == 0

    finally:
        registry_service.cleanup_model_artifact(
            artifact_filename=artifact.artifact_filename,
            settings=settings,
        )

def test_allocate_model_version_increments_counter(
    db_session,
    owner,
    experiment,
):
    first = allocate_model_version(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    second = allocate_model_version(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert first == 1

    assert second == 2

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 2


def test_model_version_maximum_boundary(
    db_session,
    owner,
    experiment,
):
    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    stored_experiment.last_model_version = (
        MAX_MODEL_VERSION - 1
    )

    db_session.flush()

    version = allocate_model_version(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert version == MAX_MODEL_VERSION

    assert stored_experiment.last_model_version == (
        MAX_MODEL_VERSION
    )

    with pytest.raises(ModelVersionLimitError):
        allocate_model_version(
            db=db_session,
            user_id=owner.id,
            experiment_id=experiment.id,
        )

    assert stored_experiment.last_model_version == (
        MAX_MODEL_VERSION
    )


def test_model_version_allocation_rolls_back(
    db_session,
    owner,
    experiment,
):
    experiment_id = experiment.id

    version = allocate_model_version(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment_id,
    )

    assert version == 1

    db_session.rollback()

    stored_experiment = db_session.get(
        Experiment,
        experiment_id,
    )

    assert stored_experiment is not None

    assert stored_experiment.last_model_version == 0

    next_version = allocate_model_version(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment_id,
    )

    assert next_version == 1

# ============================================================
# Group C: Ownership, retrieval and pagination
# ============================================================


def test_get_owned_registered_model(
    db_session,
    owner,
    registered_model,
    successful_run,
):
    model, run = get_owned_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=registered_model.id,
    )

    assert model.id == registered_model.id

    assert run.id == successful_run.id

    assert run.status == "succeeded"


def test_get_nonexistent_registered_model(
    db_session,
    owner,
):
    with pytest.raises(
        RegisteredModelNotFoundError,
        match="Registered model not found",
    ):
        get_registered_model(
            db=db_session,
            user_id=owner.id,
            model_id=uuid4(),
        )


def test_foreign_registered_model_access_rejected(
    db_session,
    other_user,
    registered_model,
):
    with pytest.raises(
        RegisteredModelNotFoundError,
        match="Registered model not found",
    ):
        get_registered_model(
            db=db_session,
            user_id=other_user.id,
            model_id=registered_model.id,
        )


def test_foreign_model_deletion_rejected(
    db_session,
    other_user,
    registered_model,
    artifact_path,
    settings,
):
    model_id = registered_model.id
    run_id = registered_model.training_run_id
    experiment_id = registered_model.experiment_id

    with pytest.raises(RegisteredModelNotFoundError):
        delete_registered_model(
            db=db_session,
            user_id=other_user.id,
            model_id=model_id,
            settings=settings,
        )

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is not None

    assert db_session.get(
        TrainingRun,
        run_id,
    ).status == "succeeded"

    assert db_session.get(
        Experiment,
        experiment_id,
    ).last_model_version == 1

    assert artifact_path.is_file()


def test_delete_nonexistent_registered_model(
    db_session,
    owner,
    settings,
):
    with pytest.raises(RegisteredModelNotFoundError):
        delete_registered_model(
            db=db_session,
            user_id=owner.id,
            model_id=uuid4(),
            settings=settings,
        )


def test_deleted_model_cannot_be_retrieved(
    db_session,
    owner,
    registered_model,
    settings,
):
    model_id = registered_model.id

    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=model_id,
        settings=settings,
    )

    with pytest.raises(RegisteredModelNotFoundError):
        get_registered_model(
            db=db_session,
            user_id=owner.id,
            model_id=model_id,
        )

# ============================================================
# Registered model listing and ownership isolation
# ============================================================


def test_empty_registered_model_list(
    db_session,
    owner,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    assert response.models == []
    assert response.total == 0
    assert response.limit == 20
    assert response.offset == 0


def test_list_owned_registered_models(
    db_session,
    owner,
    registered_model,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    assert response.total == 1

    assert len(response.models) == 1

    assert response.models[0].id == registered_model.id

    assert response.models[0].version == 1


def test_registered_model_list_isolated_between_users(
    db_session,
    owner,
    other_user,
    registered_model,
    foreign_experiment,
    settings,
):
    foreign_run = execute_training_run(
        db=db_session,
        user_id=other_user.id,
        experiment_id=foreign_experiment.id,
        settings=settings,
    )

    assert foreign_run.status == "succeeded"

    owner_response = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    foreign_response = list_registered_models(
        db=db_session,
        user_id=other_user.id,
    )

    assert owner_response.total == 1

    assert foreign_response.total == 1

    assert owner_response.models[0].id == registered_model.id

    assert (
        foreign_response.models[0].training_run_id
        == foreign_run.id
    )

    assert (
        owner_response.models[0].id
        != foreign_response.models[0].id
    )


def test_user_without_models_cannot_list_foreign_models(
    db_session,
    other_user,
    registered_model,
):
    response = list_registered_models(
        db=db_session,
        user_id=other_user.id,
    )

    assert response.total == 0

    assert response.models == []


def test_list_models_for_foreign_experiment_rejected(
    db_session,
    owner,
    foreign_experiment,
):
    with pytest.raises(
        RegisteredModelNotFoundError,
        match="Experiment not found",
    ):
        list_registered_models(
            db=db_session,
            user_id=owner.id,
            experiment_id=foreign_experiment.id,
        )


def test_list_models_for_nonexistent_experiment(
    db_session,
    owner,
):
    with pytest.raises(
        RegisteredModelNotFoundError,
        match="Experiment not found",
    ):
        list_registered_models(
            db=db_session,
            user_id=owner.id,
            experiment_id=uuid4(),
        )


def test_filter_registered_models_by_experiment(
    db_session,
    owner,
    dataset,
    experiment,
    registered_model,
    make_experiment,
    settings,
):
    another_experiment = make_experiment(
        owner.id,
        dataset.id,
        name="Registry Filter Experiment",
    )

    another_run = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=another_experiment.id,
        settings=settings,
    )

    assert another_run.status == "succeeded"

    all_models = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    filtered_models = list_registered_models(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert all_models.total == 2

    assert filtered_models.total == 1

    assert (
        filtered_models.models[0].id
        == registered_model.id
    )


def test_owned_experiment_without_models_returns_empty_list(
    db_session,
    owner,
    experiment,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
    )

    assert response.total == 0

    assert response.models == []

# ============================================================
# Public response data protection
# ============================================================


def test_model_summary_exposes_only_public_fields(
    db_session,
    owner,
    registered_model,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    summary = response.models[0].model_dump(
        mode="json"
    )

    expected_fields = {
        "id",
        "training_run_id",
        "experiment_id",
        "model_name",
        "version",
        "best_cv_score",
        "selection_metric",
        "artifact_size_bytes",
        "serialization_format",
        "class_labels",
        "created_at",
    }

    assert set(summary) == expected_fields


def test_model_detail_excludes_internal_storage_information(
    db_session,
    owner,
    registered_model,
):
    response = get_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=registered_model.id,
    )

    payload = response.model_dump(mode="json")

    assert "artifact_filename" not in payload

    assert "file_path" not in payload

    assert "storage_path" not in payload

    assert "fitted_pipeline" not in payload

    assert payload["artifact_checksum"] == (
        registered_model.artifact_checksum
    )

    assert "configuration_snapshot" in payload

    assert "evaluation_result" in payload

    assert "training_metadata" in payload

# ============================================================
# Registered model pagination
# ============================================================


@pytest.fixture
def model_history(
    db_session,
    owner,
    dataset,
    make_experiment,
    settings,
):
    configuration = make_config(
        selected_models=["logistic_regression"],
    )

    history_experiment = make_experiment(
        owner.id,
        dataset.id,
        configuration=configuration,
        name="Model History Experiment",
    )

    models = []

    for _ in range(3):
        run = execute_training_run(
            db=db_session,
            user_id=owner.id,
            experiment_id=history_experiment.id,
            settings=settings,
        )

        assert run.status == "succeeded"

        model = db_session.scalar(
            select(RegisteredModel).where(
                RegisteredModel.training_run_id == run.id
            )
        )

        assert model is not None

        models.append(model)

    return models


def test_registered_models_newest_first(
    db_session,
    owner,
    model_history,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
    )

    expected = sorted(
        model_history,
        key=lambda model: (
            model.created_at,
            model.id,
        ),
        reverse=True,
    )

    assert response.total == 3

    assert [
        model.id for model in response.models
    ] == [
        model.id for model in expected
    ]


@pytest.mark.parametrize(
    "limit,offset,expected_count",
    [
        (1, 0, 1),
        (2, 0, 2),
        (2, 2, 1),
        (2, 3, 0),
        (2, 100, 0),
        (100, 0, 3),
    ],
)
def test_registered_model_pagination(
    db_session,
    owner,
    model_history,
    limit,
    offset,
    expected_count,
):
    response = list_registered_models(
        db=db_session,
        user_id=owner.id,
        limit=limit,
        offset=offset,
    )

    assert response.total == 3

    assert response.limit == limit

    assert response.offset == offset

    assert len(response.models) == expected_count

    expected = sorted(
        model_history,
        key=lambda model: (
            model.created_at,
            model.id,
        ),
        reverse=True,
    )

    expected_page = expected[offset:offset + limit]

    assert [
        model.id for model in response.models
    ] == [
        model.id for model in expected_page
    ]


def test_registered_model_pages_do_not_overlap(
    db_session,
    owner,
    model_history,
):
    first_page = list_registered_models(
        db=db_session,
        user_id=owner.id,
        limit=2,
        offset=0,
    )

    second_page = list_registered_models(
        db=db_session,
        user_id=owner.id,
        limit=2,
        offset=2,
    )

    first_ids = {
        model.id for model in first_page.models
    }

    second_ids = {
        model.id for model in second_page.models
    }

    assert first_ids.isdisjoint(second_ids)

    assert len(first_ids | second_ids) == 3


@pytest.mark.parametrize(
    "limit,offset",
    [
        (0, 0),
        (-1, 0),
        (101, 0),
        (True, 0),
        (1.5, 0),
        ("20", 0),
        (20, -1),
        (20, True),
        (20, 1.5),
        (20, "0"),
        (20, 2_147_483_648),
    ],
)
def test_invalid_registered_model_pagination(
    db_session,
    owner,
    limit,
    offset,
):
    with pytest.raises(ValueError):
        list_registered_models(
            db=db_session,
            user_id=owner.id,
            limit=limit,
            offset=offset,
        )


# ============================================================
# Group D: Transaction reliability and failure recovery
# ============================================================


def test_artifact_verification_failure_triggers_cleanup(
    training_result,
    settings,
    monkeypatch,
):
    def simulated_verification_failure(*args, **kwargs):
        raise ModelStorageError(
            "Simulated artifact verification failure."
        )

    monkeypatch.setattr(
        registry_service,
        "verify_model_artifact",
        simulated_verification_failure,
    )

    with pytest.raises(ModelStorageError):
        prepare_model_artifact(
            pipeline=training_result.fitted_pipeline,
            settings=settings,
        )

    assert list(
        settings.model_storage_path.glob("*.joblib")
    ) == []


def test_artifact_cleanup_failure_does_not_mask_error(
    registered_model,
    artifact_path,
    settings,
    monkeypatch,
    caplog,
):
    def simulated_cleanup_failure(*args, **kwargs):
        raise OSError("Simulated filesystem failure.")

    monkeypatch.setattr(
        registry_service,
        "delete_model_artifact",
        simulated_cleanup_failure,
    )

    registry_service.cleanup_model_artifact(
        artifact_filename=registered_model.artifact_filename,
        settings=settings,
    )

    assert artifact_path.is_file()

    assert "Model artifact cleanup failed" in caplog.text


def test_artifact_save_failure_marks_training_failed(
    db_session,
    owner,
    experiment,
    settings,
    monkeypatch,
):
    def simulated_save_failure(*args, **kwargs):
        raise ModelStorageError(
            "Simulated artifact save failure."
        )

    monkeypatch.setattr(
        registry_service,
        "save_model_artifact",
        simulated_save_failure,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "The trained model artifact could not be saved."
    )

    assert response.best_model_name is None

    assert response.completed_at is not None

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
    )

    assert count == 0

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 0

    assert list(
        settings.model_storage_path.glob("*.joblib")
    ) == []


def test_registration_failure_rolls_back_model_and_version(
    db_session,
    owner,
    experiment,
    settings,
    monkeypatch,
):
    from app.services import training_run as training_service

    original_register = (
        training_service.register_trained_model
    )

    def simulated_registration_failure(*args, **kwargs):
        original_register(*args, **kwargs)

        raise InvalidModelRegistrationError(
            "Simulated registration failure."
        )

    monkeypatch.setattr(
        training_service,
        "register_trained_model",
        simulated_registration_failure,
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "The trained model could not be registered."
    )

    assert response.best_model_name is None

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
    )

    assert count == 0

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 0

    assert list(
        settings.model_storage_path.glob("*.joblib")
    ) == []


def test_model_deletion_commit_failure_preserves_artifact(
    db_session,
    owner,
    registered_model,
    artifact_path,
    settings,
    monkeypatch,
):
    model_id = registered_model.id
    run_id = registered_model.training_run_id
    experiment_id = registered_model.experiment_id

    def simulated_commit_failure():
        raise RuntimeError(
            "Simulated deletion commit failure."
        )

    monkeypatch.setattr(
        db_session,
        "commit",
        simulated_commit_failure,
    )

    with pytest.raises(
        ModelRegistryPersistenceError,
        match="Model deletion could not be confirmed",
    ):
        delete_registered_model(
            db=db_session,
            user_id=owner.id,
            model_id=model_id,
            settings=settings,
        )

    db_session.expire_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is not None

    assert db_session.get(
        TrainingRun,
        run_id,
    ).status == "succeeded"

    assert db_session.get(
        Experiment,
        experiment_id,
    ).last_model_version == 1

    assert artifact_path.is_file()


def test_model_deletion_cleanup_failure_preserves_history(
    db_session,
    owner,
    registered_model,
    artifact_path,
    settings,
    monkeypatch,
    caplog,
):
    model_id = registered_model.id
    run_id = registered_model.training_run_id
    experiment_id = registered_model.experiment_id

    def simulated_cleanup_failure(*args, **kwargs):
        raise OSError(
            "Simulated artifact deletion failure."
        )

    monkeypatch.setattr(
        registry_service,
        "delete_model_artifact",
        simulated_cleanup_failure,
    )

    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=model_id,
        settings=settings,
    )

    db_session.expire_all()

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert db_session.get(
        TrainingRun,
        run_id,
    ).status == "succeeded"

    assert db_session.get(
        Experiment,
        experiment_id,
    ).last_model_version == 1

    assert artifact_path.is_file()

    assert "Model artifact cleanup failed" in caplog.text


def test_model_deletion_with_missing_artifact(
    db_session,
    owner,
    registered_model,
    artifact_path,
    settings,
):
    model_id = registered_model.id
    run_id = registered_model.training_run_id

    artifact_path.unlink()

    delete_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=model_id,
        settings=settings,
    )

    assert db_session.get(
        RegisteredModel,
        model_id,
    ) is None

    assert db_session.get(
        TrainingRun,
        run_id,
    ).status == "succeeded"

    assert not artifact_path.exists()


def test_version_exhaustion_prevents_model_registration(
    db_session,
    owner,
    experiment,
    settings,
):
    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    stored_experiment.last_model_version = MAX_MODEL_VERSION

    db_session.commit()

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "failed"

    assert response.error_message == (
        "The trained model could not be registered."
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.experiment_id
            == experiment.id
        )
    )

    assert count == 0

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == MAX_MODEL_VERSION

    assert list(
        settings.model_storage_path.glob("*.joblib")
    ) == []


# ============================================================
# Optimized training lifecycle and artifact integrity
# ============================================================


def test_optimized_training_registry_lifecycle(
    db_session,
    owner,
    dataset,
    make_experiment,
    settings,
):
    from sklearn.metrics import (
        accuracy_score,
        f1_score,
        confusion_matrix,
    )

    from app.schemas.training import ExperimentConfig

    from app.ml_engine.data_splitter import (
        prepare_classification_data,
    )

    from app.services.training_run import get_training_run

    from test_training_run_service import load_dataset_dataframe

    configuration = ExperimentConfig.model_validate({
        "data_preparation": {
            "feature_selection": {
                "target_column": "target",
            },
        },
        "training": {
            "selected_models": [
                "logistic_regression",
            ],
            "optimization": {
                "enabled": True,
                "n_trials": 6,
                "timeout_seconds": 60,
            },
        },
    })

    original_snapshot = configuration.model_dump(
        mode="json"
    )

    experiment = make_experiment(
        owner.id,
        dataset.id,
        configuration=configuration,
        name="Optimized Registry Lifecycle",
    )

    response = execute_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        settings=settings,
    )

    assert response.status == "succeeded"

    run_id = response.id

    db_session.expire_all()

    stored_run = db_session.get(
        TrainingRun,
        run_id,
    )

    assert stored_run.status == "succeeded"

    assert (
        stored_run.configuration_snapshot
        == original_snapshot
    )

    restored = get_training_run(
        db=db_session,
        user_id=owner.id,
        experiment_id=experiment.id,
        run_id=run_id,
    )

    assert restored.model_dump(mode="json") == (
        response.model_dump(mode="json")
    )

    histories = restored.selection_result.optimization_results

    assert len(histories) == 1

    history = histories[0]

    assert history.model_name == "logistic_regression"

    assert history.requested_trials == 6
    assert history.completed_trials == 6
    assert history.failed_trials == 0
    assert history.skipped_trials == 0

    assert history.baseline.hyperparameters == (
        configuration.training.hyperparameters
        .logistic_regression.model_dump(mode="json")
    )

    assert (
        history.best_candidate.mean_score
        >= history.baseline.mean_score
    )

    assert (
        restored.best_cv_score
        == history.best_candidate.mean_score
    )

    assert (
        restored.training_metadata.best_model_hyperparameters
        == history.best_candidate.hyperparameters
    )

    # This seeded Iris regression scenario must exercise
    # persistence of genuinely optimized parameters.

    assert history.best_trial_number is not None

    assert (
        history.best_candidate.hyperparameters
        != history.baseline.hyperparameters
    )

    assert (
        history.best_candidate.mean_score
        > history.baseline.mean_score
    )

    winning_trial = history.trials[
        history.best_trial_number
    ]

    assert winning_trial.result == history.best_candidate

    stored_history = stored_run.selection_result[
        "optimization_results"
    ][0]

    assert "completed_trials" not in stored_history
    assert "failed_trials" not in stored_history
    assert "skipped_trials" not in stored_history

    registered = db_session.scalars(
        select(RegisteredModel).where(
            RegisteredModel.training_run_id == run_id
        )
    ).one()

    assert registered.version == 1

    assert registered.experiment_id == experiment.id

    assert db_session.get(
        Experiment,
        experiment.id,
    ).last_model_version == 1

    model_detail = get_registered_model(
        db=db_session,
        user_id=owner.id,
        model_id=registered.id,
    )

    assert model_detail.training_run_id == run_id

    assert (
        model_detail.configuration_snapshot.model_dump(
            mode="json"
        )
        == original_snapshot
    )

    assert (
        model_detail.training_metadata
        == restored.training_metadata
    )

    assert (
        model_detail.evaluation_result
        == restored.evaluation_result
    )

    assert (
        model_detail.environment_metadata
        == restored.environment_metadata
    )

    assert "optuna" in model_detail.environment_metadata

    pipeline = load_model_artifact(
        artifact_filename=registered.artifact_filename,
        artifact_size_bytes=registered.artifact_size_bytes,
        artifact_checksum=registered.artifact_checksum,
        settings=settings,
    )

    estimator = pipeline.named_steps["model"]

    actual_parameters = estimator.get_params(deep=False)

    for name, value in (
        history.best_candidate.hyperparameters.items()
    ):
        assert actual_parameters[name] == value

    assert (
        actual_parameters["random_state"]
        == configuration.training.random_state
    )

    from app.models.dataset import Dataset

    stored_dataset = db_session.get(
        Dataset,
        dataset.id,
    )

    assert stored_dataset is not None

    dataframe = load_dataset_dataframe(
        dataset=stored_dataset,
        settings=settings,
    )

    prepared = prepare_classification_data(
        dataframe=dataframe,
        config=configuration.data_preparation,
    )

    predictions = pipeline.predict(prepared.X_test)

    evaluation = restored.evaluation_result

    assert len(predictions) == evaluation.sample_count

    assert accuracy_score(
        prepared.y_test,
        predictions,
    ) == pytest.approx(
        evaluation.metrics.accuracy,
        abs=1e-12,
    )

    assert f1_score(
        prepared.y_test,
        predictions,
        average="macro",
        zero_division=0,
    ) == pytest.approx(
        evaluation.metrics.f1_macro,
        abs=1e-12,
    )

    expected_matrix = confusion_matrix(
        prepared.y_test,
        predictions,
        labels=list(
            evaluation.confusion_matrix.labels
        ),
    )

    np.testing.assert_array_equal(
        expected_matrix,
        evaluation.confusion_matrix.matrix,
    )

    probabilities = pipeline.predict_proba(
        prepared.X_test
    )

    assert probabilities.shape == (
        len(prepared.X_test),
        len(registered.class_labels),
    )

    assert np.isfinite(probabilities).all()

    np.testing.assert_allclose(
        probabilities.sum(axis=1),
        1.0,
        rtol=0,
        atol=1e-12,
    )

    assert configuration.model_dump(
        mode="json"
    ) == original_snapshot


def test_mismatched_estimator_parameters_prevent_registration(
    db_session,
    experiment,
    running_context,
    training_result,
    settings,
):
    from copy import deepcopy

    from app.services.training_run import TrainingArtifactError

    pipeline = deepcopy(
        training_result.fitted_pipeline
    )

    estimator = pipeline.named_steps["model"]

    original_c = estimator.get_params(deep=False)["C"]

    estimator.set_params(
        C=original_c * 2,
    )

    inconsistent_result = replace(
        training_result,
        fitted_pipeline=pipeline,
    )

    artifacts_before = set(
        settings.model_storage_path.glob("*.joblib")
    )

    with pytest.raises(
        TrainingArtifactError,
        match="could not be registered",
    ):
        complete_training_run(
            db=db_session,
            context=running_context,
            result=inconsistent_result,
            settings=settings,
        )

    db_session.expire_all()

    stored_run = db_session.get(
        TrainingRun,
        running_context.run_id,
    )

    assert stored_run.status == "running"

    count = db_session.scalar(
        select(func.count())
        .select_from(RegisteredModel)
        .where(
            RegisteredModel.training_run_id
            == running_context.run_id
        )
    )

    assert count == 0

    stored_experiment = db_session.get(
        Experiment,
        experiment.id,
    )

    assert stored_experiment.last_model_version == 0

    artifacts_after = set(
        settings.model_storage_path.glob("*.joblib")
    )

    assert artifacts_after == artifacts_before
