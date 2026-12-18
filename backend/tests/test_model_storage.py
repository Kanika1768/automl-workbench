
import hashlib
import uuid

from io import BytesIO

import numpy as np
import pandas as pd
import pytest

from sklearn.compose import ColumnTransformer
from sklearn.linear_model import (
    LogisticRegression,
    LinearRegression,
)
import os
import stat
import joblib

from app.utils import model_storage

from app.utils.model_storage import (
    StoredModelArtifact,
    ModelArtifactNotFoundError,
    ModelSerializationError,
    ModelDeserializationError,
    save_model_artifact,
    verify_model_artifact,
    open_verified_model_artifact,
    load_model_artifact,
    delete_model_artifact,
)
from sklearn.base import clone
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.config import get_settings

from app.utils.model_storage import (
    ModelStorageError,
    InvalidModelPipelineError,
    ModelArtifactTooLargeError,
    ModelArtifactIntegrityError,
    BoundedArtifactWriter,
    get_model_storage_root,
    get_model_file_path,
    validate_fitted_pipeline,
    calculate_artifact_checksum,
    validate_artifact_metadata,
)
from sklearn.datasets import load_iris

from app.schemas.training import ExperimentConfig

from app.ml_engine.trainer import (
    train_classification_model,
)

# ============================================================
# Test fixtures
# ============================================================


@pytest.fixture
def settings(tmp_path):
    """Use isolated temporary storage directories."""

    return get_settings().model_copy(
        update={
            "model_storage_dir": tmp_path / "models",
            "dataset_storage_dir": tmp_path / "datasets",
            "max_model_size_mb": 1,
        }
    )


@pytest.fixture
def training_data():
    """Provide a small binary classification dataset."""

    X = pd.DataFrame(
        {
            "age": [20, 25, 30, 35, 40, 45, 50, 55],
            "income": [
                20000,
                25000,
                30000,
                35000,
                60000,
                65000,
                70000,
                75000,
            ],
        }
    )

    y = pd.Series(
        [0, 0, 0, 0, 1, 1, 1, 1],
        name="target",
    )

    return X, y


@pytest.fixture
def unfitted_pipeline():
    """Create a valid but unfitted classification pipeline."""

    preprocessor = ColumnTransformer(
        [
            (
                "numerical",
                StandardScaler(),
                ["age", "income"],
            ),
        ]
    )

    return Pipeline(
        [
            ("preprocessor", preprocessor),
            (
                "model",
                LogisticRegression(
                    max_iter=1000,
                    random_state=42,
                ),
            ),
        ]
    )


@pytest.fixture
def fitted_pipeline(
    unfitted_pipeline,
    training_data,
):
    """Fit an independent copy of the classification pipeline."""

    X, y = training_data

    pipeline = clone(unfitted_pipeline)

    return pipeline.fit(X, y)

@pytest.fixture
def artifact_filename():
    return f"{uuid.uuid4().hex}.joblib"


# ============================================================
# Storage root validation
# ============================================================


def test_get_model_storage_root(settings):

    root = get_model_storage_root(settings)

    assert root == settings.model_storage_path


def test_reject_identical_storage_directories(
    settings,
):

    invalid_settings = settings.model_copy(
        update={
            "model_storage_dir": (
                settings.dataset_storage_path
            ),
        }
    )

    with pytest.raises(ModelStorageError):
        get_model_storage_root(invalid_settings)


def test_reject_model_storage_inside_dataset_storage(
    settings,
):

    invalid_settings = settings.model_copy(
        update={
            "model_storage_dir": (
                settings.dataset_storage_path / "models"
            ),
        }
    )

    with pytest.raises(ModelStorageError):
        get_model_storage_root(invalid_settings)


def test_reject_dataset_storage_inside_model_storage(
    settings,
):

    invalid_settings = settings.model_copy(
        update={
            "dataset_storage_dir": (
                settings.model_storage_path / "datasets"
            ),
        }
    )

    with pytest.raises(ModelStorageError):
        get_model_storage_root(invalid_settings)


# ============================================================
# Artifact filename and path validation
# ============================================================


def test_valid_model_artifact_path(
    settings,
    artifact_filename,
):

    path = get_model_file_path(
        artifact_filename,
        settings,
    )

    assert path.parent == settings.model_storage_path
    assert path.name == artifact_filename
    assert path.suffix == ".joblib"


@pytest.mark.parametrize(
    "filename",
    [
        "",
        "model.joblib",
        "../model.joblib",
        "/tmp/model.joblib",
        "folder/model.joblib",
        r"folder\model.joblib",
        "a" * 31 + ".joblib",
        "a" * 33 + ".joblib",
        "A" * 32 + ".joblib",
        "g" * 32 + ".joblib",
        "a" * 32 + ".pkl",
        "a" * 32 + ".pickle",
        "a" * 32 + ".JOBLIB",
        "a" * 32 + ".joblib\n",
        "a" * 32 + ".joblib\x00",
        None,
        123,
    ],
)
def test_reject_invalid_artifact_filename(
    settings,
    filename,
):

    with pytest.raises(ModelStorageError):
        get_model_file_path(
            filename,
            settings,
        )


def test_reject_artifact_symbolic_link(
    settings,
    artifact_filename,
    tmp_path,
):

    settings.model_storage_path.mkdir(
        parents=True,
        exist_ok=True,
    )

    target = tmp_path / "external.joblib"

    target.write_bytes(b"external file")

    link = (
        settings.model_storage_path
        / artifact_filename
    )

    link.symlink_to(target)

    with pytest.raises(ModelStorageError):
        get_model_file_path(
            artifact_filename,
            settings,
        )

    assert target.read_bytes() == b"external file"


def test_reject_dangling_artifact_symbolic_link(
    settings,
    artifact_filename,
    tmp_path,
):

    settings.model_storage_path.mkdir(
        parents=True,
        exist_ok=True,
    )

    link = (
        settings.model_storage_path
        / artifact_filename
    )

    link.symlink_to(
        tmp_path / "missing.joblib"
    )

    assert link.is_symlink()
    assert not link.exists()

    with pytest.raises(ModelStorageError):
        get_model_file_path(
            artifact_filename,
            settings,
        )


# ============================================================
# SHA-256 checksum calculation
# ============================================================


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"automl-workbench",
        b"\x00\x01\x02\xff",
        b"x" * (1024 * 1024 + 100),
    ],
)
def test_calculate_artifact_checksum(data):

    source = BytesIO(data)

    actual = calculate_artifact_checksum(
        source
    )

    expected = hashlib.sha256(
        data
    ).hexdigest()

    assert actual == expected
    assert len(actual) == 64
    assert source.tell() == 0


def test_checksum_reads_from_start():

    data = b"complete artifact contents"

    source = BytesIO(data)

    source.seek(5)

    checksum = calculate_artifact_checksum(
        source
    )

    assert checksum == hashlib.sha256(
        data
    ).hexdigest()

    assert source.tell() == 0


# ============================================================
# Artifact metadata validation
# ============================================================


def test_valid_artifact_metadata(settings):

    validate_artifact_metadata(
        artifact_size_bytes=1024,
        artifact_checksum="a" * 64,
        settings=settings,
    )


def test_accept_exact_artifact_size_limit(
    settings,
):

    validate_artifact_metadata(
        artifact_size_bytes=(
            settings.max_model_size_bytes
        ),
        artifact_checksum="a" * 64,
        settings=settings,
    )


@pytest.mark.parametrize(
    "size",
    [
        0,
        -1,
        -1024,
        1.5,
        "1024",
        True,
        None,
    ],
)
def test_reject_invalid_artifact_size(
    settings,
    size,
):

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        validate_artifact_metadata(
            artifact_size_bytes=size,
            artifact_checksum="a" * 64,
            settings=settings,
        )


def test_reject_oversized_artifact_metadata(
    settings,
):

    with pytest.raises(
        ModelArtifactTooLargeError
    ):
        validate_artifact_metadata(
            artifact_size_bytes=(
                settings.max_model_size_bytes + 1
            ),
            artifact_checksum="a" * 64,
            settings=settings,
        )


@pytest.mark.parametrize(
    "checksum",
    [
        "",
        "a" * 63,
        "a" * 65,
        "A" * 64,
        "g" * 64,
        "a" * 63 + " ",
        None,
        123,
    ],
)
def test_reject_invalid_artifact_checksum(
    settings,
    checksum,
):

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        validate_artifact_metadata(
            artifact_size_bytes=1024,
            artifact_checksum=checksum,
            settings=settings,
        )


# ============================================================
# Fitted pipeline validation
# ============================================================


def test_accept_fitted_classification_pipeline(
    fitted_pipeline,
):

    validate_fitted_pipeline(
        fitted_pipeline
    )


@pytest.mark.parametrize(
    "value",
    [
        None,
        {},
        [],
        "pipeline",
        123,
    ],
)
def test_reject_non_pipeline_objects(value):

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(value)


def test_reject_standalone_classifier(
    training_data,
):

    X, y = training_data

    estimator = LogisticRegression(
        max_iter=1000
    ).fit(X, y)

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            estimator
        )


def test_reject_empty_pipeline():

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            Pipeline([])
        )


def test_reject_unfitted_pipeline(
    unfitted_pipeline,
):

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            unfitted_pipeline
        )


def test_reject_pipeline_with_missing_step():

    pipeline = Pipeline(
        [
            ("model", LogisticRegression()),
        ]
    )

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            pipeline
        )


def test_reject_incorrect_pipeline_step_names(
    fitted_pipeline,
):

    pipeline = Pipeline(
        [
            (
                "transformer",
                fitted_pipeline.named_steps[
                    "preprocessor"
                ],
            ),
            (
                "classifier",
                fitted_pipeline.named_steps[
                    "model"
                ],
            ),
        ]
    )

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            pipeline
        )


def test_reject_regression_pipeline(
    training_data,
):

    X, y = training_data

    pipeline = Pipeline(
        [
            ("preprocessor", StandardScaler()),
            ("model", LinearRegression()),
        ]
    )

    pipeline.fit(X, y)

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            pipeline
        )


def test_reject_unfitted_preprocessor(
    fitted_pipeline,
):

    fitted_pipeline.set_params(
        preprocessor=StandardScaler()
    )

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            fitted_pipeline
        )


def test_reject_unfitted_estimator(
    fitted_pipeline,
):

    fitted_pipeline.set_params(
        model=LogisticRegression()
    )

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            fitted_pipeline
        )


@pytest.mark.parametrize(
    "class_count",
    [0, 1, 101, 200],
)
def test_reject_invalid_classifier_class_count(
    fitted_pipeline,
    class_count,
):

    fitted_pipeline.named_steps[
        "model"
    ].classes_ = np.arange(class_count)

    with pytest.raises(
        InvalidModelPipelineError
    ):
        validate_fitted_pipeline(
            fitted_pipeline
        )


# ============================================================
# Bounded artifact writer
# ============================================================


def test_bounded_writer_successful_write():

    destination = BytesIO()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=10,
    )

    assert writer.write(b"hello") == 5
    assert writer.bytes_written == 5
    assert writer.tell() == 5

    writer.flush()

    assert destination.getvalue() == b"hello"


def test_bounded_writer_accepts_exact_limit():

    destination = BytesIO()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=5,
    )

    assert writer.write(b"hello") == 5
    assert writer.bytes_written == 5


def test_bounded_writer_multiple_writes():

    destination = BytesIO()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=10,
    )

    writer.write(b"hello")
    writer.write(b"world")

    assert writer.bytes_written == 10
    assert destination.getvalue() == b"helloworld"


def test_bounded_writer_rejects_oversized_write():

    destination = BytesIO()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=4,
    )

    with pytest.raises(
        ModelArtifactTooLargeError
    ):
        writer.write(b"hello")

    assert writer.bytes_written == 0
    assert destination.getvalue() == b""


def test_bounded_writer_rejects_cumulative_overflow():

    destination = BytesIO()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=8,
    )

    writer.write(b"hello")

    with pytest.raises(
        ModelArtifactTooLargeError
    ):
        writer.write(b"world")

    assert writer.bytes_written == 5
    assert destination.getvalue() == b"hello"


def test_bounded_writer_detects_incomplete_write():

    class PartialWriter(BytesIO):

        def write(self, data):
            return super().write(data[:2])

    destination = PartialWriter()

    writer = BoundedArtifactWriter(
        destination=destination,
        max_size_bytes=10,
    )

    with pytest.raises(
        OSError,
        match="Incomplete model artifact write",
    ):
        writer.write(b"hello")


# ============================================================
# Artifact lifecycle fixtures
# ============================================================


@pytest.fixture
def stored_artifact(
    fitted_pipeline,
    settings,
):
    return save_model_artifact(
        fitted_pipeline,
        settings,
    )


@pytest.fixture
def artifact_metadata(
    stored_artifact,
    settings,
):
    return {
        "artifact_filename": (
            stored_artifact.artifact_filename
        ),
        "artifact_size_bytes": (
            stored_artifact.artifact_size_bytes
        ),
        "artifact_checksum": (
            stored_artifact.artifact_checksum
        ),
        "settings": settings,
    }


# ============================================================
# Successful artifact serialization
# ============================================================


def test_save_model_artifact(stored_artifact):

    assert isinstance(
        stored_artifact,
        StoredModelArtifact,
    )

    assert stored_artifact.file_path.is_file()

    assert (
        stored_artifact.serialization_format
        == "joblib"
    )

    assert stored_artifact.artifact_size_bytes > 0


def test_saved_artifact_filename(
    stored_artifact,
):

    filename = stored_artifact.artifact_filename

    assert len(filename) == 39
    assert filename.endswith(".joblib")

    uuid.UUID(hex=filename[:-7])

    assert stored_artifact.file_path.name == filename


def test_saved_artifact_storage_location(
    stored_artifact,
    settings,
):

    assert (
        stored_artifact.file_path.parent
        == settings.model_storage_path
    )


def test_saved_artifact_size(stored_artifact):

    assert (
        stored_artifact.file_path.stat().st_size
        == stored_artifact.artifact_size_bytes
    )


def test_saved_artifact_checksum(
    stored_artifact,
):

    actual = hashlib.sha256(
        stored_artifact.file_path.read_bytes()
    ).hexdigest()

    assert (
        actual
        == stored_artifact.artifact_checksum
    )


def test_saved_artifact_file_permissions(
    stored_artifact,
):

    permissions = stat.S_IMODE(
        stored_artifact.file_path.stat().st_mode
    )

    assert permissions == 0o600


def test_created_storage_directory_permissions(
    stored_artifact,
    settings,
):

    permissions = stat.S_IMODE(
        settings.model_storage_path.stat().st_mode
    )

    assert permissions == 0o700


def test_multiple_artifacts_have_unique_filenames(
    fitted_pipeline,
    settings,
):

    first = save_model_artifact(
        fitted_pipeline,
        settings,
    )

    second = save_model_artifact(
        fitted_pipeline,
        settings,
    )

    assert (
        first.artifact_filename
        != second.artifact_filename
    )

    assert first.file_path.exists()
    assert second.file_path.exists()


def test_serialization_does_not_modify_predictions(
    fitted_pipeline,
    training_data,
    settings,
):

    X, _ = training_data

    before = fitted_pipeline.predict(X)

    save_model_artifact(
        fitted_pipeline,
        settings,
    )

    after = fitted_pipeline.predict(X)

    np.testing.assert_array_equal(
        before,
        after,
    )


# ============================================================
# Serialization failure and cleanup
# ============================================================


def test_save_rejects_unfitted_pipeline(
    unfitted_pipeline,
    settings,
):

    with pytest.raises(
        InvalidModelPipelineError
    ):
        save_model_artifact(
            unfitted_pipeline,
            settings,
        )

    assert not settings.model_storage_path.exists()


def test_save_rejects_invalid_pipeline(settings):

    with pytest.raises(
        InvalidModelPipelineError
    ):
        save_model_artifact(
            {"invalid": "pipeline"},
            settings,
        )

    assert not settings.model_storage_path.exists()


def test_save_prevents_artifact_overwrite(
    fitted_pipeline,
    stored_artifact,
    settings,
    monkeypatch,
):

    original_contents = (
        stored_artifact.file_path.read_bytes()
    )

    existing_uuid = uuid.UUID(
        hex=stored_artifact.artifact_filename[:-7]
    )

    monkeypatch.setattr(
        model_storage.uuid,
        "uuid4",
        lambda: existing_uuid,
    )

    with pytest.raises(
        ModelSerializationError
    ):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert (
        stored_artifact.file_path.read_bytes()
        == original_contents
    )


def test_save_rejects_oversized_artifact(
    fitted_pipeline,
    settings,
    monkeypatch,
):

    def oversized_dump(
        pipeline,
        destination,
        **kwargs,
    ):
        destination.write(
            b"x" * settings.max_model_size_bytes
        )

        destination.write(b"x")

    monkeypatch.setattr(
        model_storage.joblib,
        "dump",
        oversized_dump,
    )

    with pytest.raises(
        ModelArtifactTooLargeError
    ):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert list(
        settings.model_storage_path.iterdir()
    ) == []


def test_save_rejects_empty_artifact(
    fitted_pipeline,
    settings,
    monkeypatch,
):

    def empty_dump(*args, **kwargs):
        return None

    monkeypatch.setattr(
        model_storage.joblib,
        "dump",
        empty_dump,
    )

    with pytest.raises(
        ModelSerializationError,
        match="empty",
    ):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert list(
        settings.model_storage_path.iterdir()
    ) == []


@pytest.mark.parametrize(
    "exception_type",
    [ValueError, TypeError, OSError],
)
def test_cleanup_after_serialization_failure(
    fitted_pipeline,
    settings,
    monkeypatch,
    exception_type,
):

    def failing_dump(
        pipeline,
        destination,
        **kwargs,
    ):
        destination.write(b"partial artifact")

        raise exception_type(
            "Simulated serialization failure"
        )

    monkeypatch.setattr(
        model_storage.joblib,
        "dump",
        failing_dump,
    )

    with pytest.raises(
        ModelSerializationError
    ):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert list(
        settings.model_storage_path.iterdir()
    ) == []


@pytest.mark.parametrize(
    "exception_type",
    [MemoryError, KeyboardInterrupt, SystemExit],
)
def test_cleanup_after_interrupted_serialization(
    fitted_pipeline,
    settings,
    monkeypatch,
    exception_type,
):

    def interrupted_dump(
        pipeline,
        destination,
        **kwargs,
    ):
        destination.write(b"partial artifact")

        raise exception_type()

    monkeypatch.setattr(
        model_storage.joblib,
        "dump",
        interrupted_dump,
    )

    with pytest.raises(exception_type):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert list(
        settings.model_storage_path.iterdir()
    ) == []


def test_cleanup_after_fsync_failure(
    fitted_pipeline,
    settings,
    monkeypatch,
):

    def failing_fsync(*args):
        raise OSError(
            "Simulated disk synchronization failure"
        )

    monkeypatch.setattr(
        model_storage.os,
        "fsync",
        failing_fsync,
    )

    with pytest.raises(
        ModelSerializationError
    ):
        save_model_artifact(
            fitted_pipeline,
            settings,
        )

    assert list(
        settings.model_storage_path.iterdir()
    ) == []


# ============================================================
# Artifact integrity verification
# ============================================================


def test_verify_valid_artifact(
    artifact_metadata,
):

    verify_model_artifact(
        **artifact_metadata
    )


def test_verified_artifact_handle(
    artifact_metadata,
    stored_artifact,
):

    with open_verified_model_artifact(
        **artifact_metadata
    ) as source:

        assert source.tell() == 0

        assert (
            source.read()
            == stored_artifact.file_path.read_bytes()
        )

    assert source.closed


def test_reject_incorrect_registered_size(
    artifact_metadata,
):

    artifact_metadata[
        "artifact_size_bytes"
    ] += 1

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_incorrect_registered_checksum(
    artifact_metadata,
):

    artifact_metadata[
        "artifact_checksum"
    ] = "0" * 64

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_truncated_artifact(
    stored_artifact,
    artifact_metadata,
):

    data = stored_artifact.file_path.read_bytes()

    stored_artifact.file_path.write_bytes(
        data[:-1]
    )

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_artifact_with_appended_bytes(
    stored_artifact,
    artifact_metadata,
):

    with stored_artifact.file_path.open("ab") as file:
        file.write(b"unexpected bytes")

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_same_size_corrupted_artifact(
    stored_artifact,
    artifact_metadata,
):

    data = bytearray(
        stored_artifact.file_path.read_bytes()
    )

    data[0] ^= 0xFF

    stored_artifact.file_path.write_bytes(
        data
    )

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_missing_artifact(
    stored_artifact,
    artifact_metadata,
):

    stored_artifact.file_path.unlink()

    with pytest.raises(
        ModelArtifactNotFoundError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_oversized_artifact_on_disk(
    stored_artifact,
    artifact_metadata,
    settings,
):

    with stored_artifact.file_path.open("wb") as file:
        file.truncate(
            settings.max_model_size_bytes + 1
        )

    with pytest.raises(
        ModelArtifactTooLargeError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_directory_as_artifact(
    stored_artifact,
    artifact_metadata,
):

    stored_artifact.file_path.unlink()

    stored_artifact.file_path.mkdir()

    with pytest.raises(ModelStorageError):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_fifo_as_artifact(
    stored_artifact,
    artifact_metadata,
):

    stored_artifact.file_path.unlink()

    os.mkfifo(
        stored_artifact.file_path
    )

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        verify_model_artifact(
            **artifact_metadata
        )


def test_reject_symlink_as_artifact(
    stored_artifact,
    artifact_metadata,
    tmp_path,
):

    external_file = (
        tmp_path / "external.joblib"
    )

    external_file.write_bytes(
        stored_artifact.file_path.read_bytes()
    )

    stored_artifact.file_path.unlink()

    stored_artifact.file_path.symlink_to(
        external_file
    )

    with pytest.raises(ModelStorageError):
        verify_model_artifact(
            **artifact_metadata
        )

    assert external_file.is_file()


# ============================================================
# Trusted model deserialization
# ============================================================


def test_load_valid_fitted_pipeline(
    artifact_metadata,
):

    restored = load_model_artifact(
        **artifact_metadata
    )

    assert isinstance(restored, Pipeline)

    validate_fitted_pipeline(restored)


def test_loaded_pipeline_prediction_consistency(
    fitted_pipeline,
    training_data,
    artifact_metadata,
):

    X, _ = training_data

    restored = load_model_artifact(
        **artifact_metadata
    )

    np.testing.assert_array_equal(
        fitted_pipeline.predict(X),
        restored.predict(X),
    )


def test_loaded_pipeline_probability_consistency(
    fitted_pipeline,
    training_data,
    artifact_metadata,
):

    X, _ = training_data

    restored = load_model_artifact(
        **artifact_metadata
    )

    np.testing.assert_allclose(
        fitted_pipeline.predict_proba(X),
        restored.predict_proba(X),
    )


def test_loaded_pipeline_class_consistency(
    fitted_pipeline,
    artifact_metadata,
):

    restored = load_model_artifact(
        **artifact_metadata
    )

    np.testing.assert_array_equal(
        fitted_pipeline.classes_,
        restored.classes_,
    )


def test_integrity_failure_prevents_deserialization(
    artifact_metadata,
    monkeypatch,
):

    artifact_metadata[
        "artifact_checksum"
    ] = "0" * 64

    def forbidden_load(*args, **kwargs):
        pytest.fail(
            "Joblib must not load an invalid artifact."
        )

    monkeypatch.setattr(
        model_storage.joblib,
        "load",
        forbidden_load,
    )

    with pytest.raises(
        ModelArtifactIntegrityError
    ):
        load_model_artifact(
            **artifact_metadata
        )


def test_verify_does_not_deserialize(
    artifact_metadata,
    monkeypatch,
):

    def forbidden_load(*args, **kwargs):
        pytest.fail(
            "Verification must not deserialize."
        )

    monkeypatch.setattr(
        model_storage.joblib,
        "load",
        forbidden_load,
    )

    verify_model_artifact(
        **artifact_metadata
    )


def test_reject_invalid_serialized_contents(
    stored_artifact,
    artifact_metadata,
):

    data = b"not a valid joblib artifact"

    stored_artifact.file_path.write_bytes(data)

    artifact_metadata[
        "artifact_size_bytes"
    ] = len(data)

    artifact_metadata[
        "artifact_checksum"
    ] = hashlib.sha256(data).hexdigest()

    with pytest.raises(
        ModelDeserializationError
    ):
        load_model_artifact(
            **artifact_metadata
        )


def test_reject_serialized_non_pipeline(
    stored_artifact,
    artifact_metadata,
):

    joblib.dump(
        {"invalid": "pipeline"},
        stored_artifact.file_path,
    )

    data = stored_artifact.file_path.read_bytes()

    artifact_metadata[
        "artifact_size_bytes"
    ] = len(data)

    artifact_metadata[
        "artifact_checksum"
    ] = hashlib.sha256(data).hexdigest()

    with pytest.raises(
        ModelDeserializationError
    ):
        load_model_artifact(
            **artifact_metadata
        )


def test_reject_serialized_unfitted_pipeline(
    unfitted_pipeline,
    stored_artifact,
    artifact_metadata,
):

    joblib.dump(
        unfitted_pipeline,
        stored_artifact.file_path,
    )

    data = stored_artifact.file_path.read_bytes()

    artifact_metadata[
        "artifact_size_bytes"
    ] = len(data)

    artifact_metadata[
        "artifact_checksum"
    ] = hashlib.sha256(data).hexdigest()

    with pytest.raises(
        ModelDeserializationError
    ):
        load_model_artifact(
            **artifact_metadata
        )


def test_deserialization_preserves_memory_error(
    artifact_metadata,
    monkeypatch,
):

    def failing_load(*args, **kwargs):
        raise MemoryError()

    monkeypatch.setattr(
        model_storage.joblib,
        "load",
        failing_load,
    )

    with pytest.raises(MemoryError):
        load_model_artifact(
            **artifact_metadata
        )


# ============================================================
# Artifact deletion
# ============================================================


def test_delete_existing_artifact(
    stored_artifact,
    settings,
):

    delete_model_artifact(
        stored_artifact.artifact_filename,
        settings,
    )

    assert not stored_artifact.file_path.exists()


def test_delete_missing_artifact(
    artifact_filename,
    settings,
):

    delete_model_artifact(
        artifact_filename,
        settings,
    )


def test_repeated_artifact_deletion(
    stored_artifact,
    settings,
):

    for _ in range(2):

        delete_model_artifact(
            stored_artifact.artifact_filename,
            settings,
        )

    assert not stored_artifact.file_path.exists()


def test_delete_preserves_other_artifacts(
    stored_artifact,
    fitted_pipeline,
    settings,
):

    second = save_model_artifact(
        fitted_pipeline,
        settings,
    )

    delete_model_artifact(
        stored_artifact.artifact_filename,
        settings,
    )

    assert not stored_artifact.file_path.exists()

    assert second.file_path.is_file()


def test_delete_rejects_path_traversal(
    settings,
    tmp_path,
):

    external_file = (
        tmp_path / "external.joblib"
    )

    external_file.write_bytes(b"external")

    with pytest.raises(ModelStorageError):

        delete_model_artifact(
            "../external.joblib",
            settings,
        )

    assert external_file.read_bytes() == b"external"


def test_delete_rejects_symbolic_link(
    stored_artifact,
    settings,
    tmp_path,
):

    external_file = (
        tmp_path / "external.joblib"
    )

    external_file.write_bytes(b"external")

    stored_artifact.file_path.unlink()

    stored_artifact.file_path.symlink_to(
        external_file
    )

    with pytest.raises(ModelStorageError):

        delete_model_artifact(
            stored_artifact.artifact_filename,
            settings,
        )

    assert external_file.read_bytes() == b"external"

    assert stored_artifact.file_path.is_symlink()


def test_delete_rejects_directory(
    stored_artifact,
    settings,
):

    stored_artifact.file_path.unlink()

    stored_artifact.file_path.mkdir()

    with pytest.raises(ModelStorageError):

        delete_model_artifact(
            stored_artifact.artifact_filename,
            settings,
        )

    assert stored_artifact.file_path.is_dir()


def test_delete_rejects_fifo(
    stored_artifact,
    settings,
):

    stored_artifact.file_path.unlink()

    os.mkfifo(
        stored_artifact.file_path
    )

    with pytest.raises(ModelStorageError):

        delete_model_artifact(
            stored_artifact.artifact_filename,
            settings,
        )

    assert stat.S_ISFIFO(
        stored_artifact.file_path.lstat().st_mode
    )



# ============================================================
# Actual AutoML pipeline serialization tests
# ============================================================


SUPPORTED_CLASSIFIERS = [
    "logistic_regression",
    "knn",
    "decision_tree",
    "random_forest",
    "svm",
]


PROBABILITY_CLASSIFIERS = [
    "logistic_regression",
    "knn",
    "decision_tree",
    "random_forest",
]


DECISION_SCORE_CLASSIFIERS = [
    "logistic_regression",
    "svm",
]


# ============================================================
# Actual AutoML training fixtures
# ============================================================


@pytest.fixture(scope="module")
def iris_dataframe():

    iris = load_iris(as_frame=True)

    return iris.frame.copy()


@pytest.fixture(scope="module")
def mixed_dataframe():

    rng = np.random.default_rng(42)

    row_count = 120

    age = rng.integers(
        20,
        65,
        size=row_count,
    ).astype(float)

    income = rng.integers(
        20000,
        100000,
        size=row_count,
    ).astype(float)

    department = rng.choice(
        ["Engineering", "Finance", "Sales"],
        size=row_count,
    ).astype(object)

    active = rng.choice(
        [True, False],
        size=row_count,
    )

    target = np.where(
        (income > 60000) | (age > 50),
        "Yes",
        "No",
    )

    # Introduce missing and non-finite feature values.
    age[::11] = np.nan
    income[::13] = np.inf
    department[::9] = None

    return pd.DataFrame(
        {
            "customer_id": np.arange(row_count),
            "age": age,
            "income": income,
            "department": department,
            "active": active,
            "target": target,
        }
    )


@pytest.fixture(scope="module")
def train_actual_pipeline():

    def train(
        dataframe,
        model_name,
        excluded_columns=(),
    ):

        config = ExperimentConfig.model_validate(
            {
                "data_preparation": {
                    "feature_selection": {
                        "target_column": "target",
                        "excluded_columns": list(
                            excluded_columns
                        ),
                    },
                    "split": {
                        "test_size": 0.2,
                        "random_state": 42,
                    },
                },
                "training": {
                    "selected_models": [
                        model_name
                    ],
                    "selection_metric": "f1_macro",
                    "cross_validation": {
                        "n_splits": 3,
                        "random_state": 42,
                    },
                },
            }
        )

        result = train_classification_model(
            dataframe,
            config,
        )

        assert result.best_model_name == model_name

        validate_fitted_pipeline(
            result.fitted_pipeline
        )

        return result.fitted_pipeline

    return train


@pytest.fixture(scope="module")
def trained_iris_pipelines(
    iris_dataframe,
    train_actual_pipeline,
):

    return {
        model_name: train_actual_pipeline(
            iris_dataframe,
            model_name,
        )
        for model_name in SUPPORTED_CLASSIFIERS
    }


@pytest.fixture(scope="module")
def trained_mixed_pipelines(
    mixed_dataframe,
    train_actual_pipeline,
):

    return {
        model_name: train_actual_pipeline(
            mixed_dataframe,
            model_name,
            excluded_columns=("customer_id",),
        )
        for model_name in SUPPORTED_CLASSIFIERS
    }


@pytest.fixture
def roundtrip_pipeline(settings):

    def roundtrip(pipeline):

        artifact = save_model_artifact(
            pipeline,
            settings,
        )

        metadata = {
            "artifact_filename": (
                artifact.artifact_filename
            ),
            "artifact_size_bytes": (
                artifact.artifact_size_bytes
            ),
            "artifact_checksum": (
                artifact.artifact_checksum
            ),
            "settings": settings,
        }

        verify_model_artifact(**metadata)

        restored = load_model_artifact(
            **metadata
        )

        return restored

    return roundtrip


# ============================================================
# Multiclass prediction consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_actual_model_prediction_roundtrip(
    model_name,
    trained_iris_pipelines,
    iris_dataframe,
    roundtrip_pipeline,
):

    pipeline = trained_iris_pipelines[
        model_name
    ]

    X = iris_dataframe.drop(
        columns=["target"]
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    np.testing.assert_array_equal(
        pipeline.predict(X),
        restored.predict(X),
    )


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_actual_model_class_labels_roundtrip(
    model_name,
    trained_iris_pipelines,
    roundtrip_pipeline,
):

    pipeline = trained_iris_pipelines[
        model_name
    ]

    restored = roundtrip_pipeline(
        pipeline
    )

    np.testing.assert_array_equal(
        pipeline.classes_,
        restored.classes_,
    )

    assert len(restored.classes_) == 3


# ============================================================
# Probability consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    PROBABILITY_CLASSIFIERS,
)
def test_actual_model_probability_roundtrip(
    model_name,
    trained_iris_pipelines,
    iris_dataframe,
    roundtrip_pipeline,
):

    pipeline = trained_iris_pipelines[
        model_name
    ]

    X = iris_dataframe.drop(
        columns=["target"]
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    original_probabilities = (
        pipeline.predict_proba(X)
    )

    restored_probabilities = (
        restored.predict_proba(X)
    )

    np.testing.assert_allclose(
        original_probabilities,
        restored_probabilities,
        rtol=1e-10,
        atol=1e-12,
    )

    np.testing.assert_allclose(
        restored_probabilities.sum(axis=1),
        np.ones(len(X)),
        rtol=1e-10,
        atol=1e-12,
    )


# ============================================================
# Decision score consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    DECISION_SCORE_CLASSIFIERS,
)
def test_actual_model_decision_score_roundtrip(
    model_name,
    trained_iris_pipelines,
    iris_dataframe,
    roundtrip_pipeline,
):

    pipeline = trained_iris_pipelines[
        model_name
    ]

    X = iris_dataframe.drop(
        columns=["target"]
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    original_scores = (
        pipeline.decision_function(X)
    )

    restored_scores = (
        restored.decision_function(X)
    )

    np.testing.assert_allclose(
        original_scores,
        restored_scores,
        rtol=1e-10,
        atol=1e-12,
    )


# ============================================================
# Mixed feature prediction consistency
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_mixed_feature_prediction_roundtrip(
    model_name,
    trained_mixed_pipelines,
    mixed_dataframe,
    roundtrip_pipeline,
):

    pipeline = trained_mixed_pipelines[
        model_name
    ]

    X = mixed_dataframe.drop(
        columns=[
            "customer_id",
            "target",
        ]
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    np.testing.assert_array_equal(
        pipeline.predict(X),
        restored.predict(X),
    )


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_raw_unseen_input_roundtrip(
    model_name,
    trained_mixed_pipelines,
    roundtrip_pipeline,
):

    pipeline = trained_mixed_pipelines[
        model_name
    ]

    raw_input = pd.DataFrame(
        {
            "age": [
                28.0,
                np.nan,
                55.0,
                40.0,
            ],
            "income": [
                45000.0,
                80000.0,
                np.inf,
                np.nan,
            ],
            "department": [
                "Marketing",
                None,
                "Engineering",
                "Unknown Department",
            ],
            "active": [
                True,
                False,
                True,
                False,
            ],
        }
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    original_predictions = (
        pipeline.predict(raw_input)
    )

    restored_predictions = (
        restored.predict(raw_input)
    )

    np.testing.assert_array_equal(
        original_predictions,
        restored_predictions,
    )

    assert len(restored_predictions) == 4

    assert set(
        restored_predictions
    ).issubset({"Yes", "No"})


# ============================================================
# Fitted preprocessing preservation
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_fitted_preprocessing_roundtrip(
    model_name,
    trained_mixed_pipelines,
    mixed_dataframe,
    roundtrip_pipeline,
):

    pipeline = trained_mixed_pipelines[
        model_name
    ]

    X = mixed_dataframe.drop(
        columns=[
            "customer_id",
            "target",
        ]
    )

    restored = roundtrip_pipeline(
        pipeline
    )

    original_preprocessor = (
        pipeline.named_steps["preprocessor"]
    )

    restored_preprocessor = (
        restored.named_steps["preprocessor"]
    )

    original_transformed = (
        original_preprocessor.transform(X)
    )

    restored_transformed = (
        restored_preprocessor.transform(X)
    )

    # Support both sparse and dense outputs.
    if hasattr(
        original_transformed,
        "toarray",
    ):
        original_transformed = (
            original_transformed.toarray()
        )

    if hasattr(
        restored_transformed,
        "toarray",
    ):
        restored_transformed = (
            restored_transformed.toarray()
        )

    np.testing.assert_allclose(
        original_transformed,
        restored_transformed,
        rtol=1e-10,
        atol=1e-12,
    )

    np.testing.assert_array_equal(
        original_preprocessor.get_feature_names_out(),
        restored_preprocessor.get_feature_names_out(),
    )

    assert np.isfinite(
        restored_transformed
    ).all()


# ============================================================
# String class label preservation
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_string_class_labels_roundtrip(
    model_name,
    trained_mixed_pipelines,
    roundtrip_pipeline,
):

    pipeline = trained_mixed_pipelines[
        model_name
    ]

    restored = roundtrip_pipeline(
        pipeline
    )

    np.testing.assert_array_equal(
        pipeline.classes_,
        restored.classes_,
    )

    assert set(
        restored.classes_
    ) == {"Yes", "No"}


# ============================================================
# Input feature schema preservation
# ============================================================


@pytest.mark.parametrize(
    "model_name",
    SUPPORTED_CLASSIFIERS,
)
def test_input_feature_names_roundtrip(
    model_name,
    trained_mixed_pipelines,
    roundtrip_pipeline,
):

    pipeline = trained_mixed_pipelines[
        model_name
    ]

    restored = roundtrip_pipeline(
        pipeline
    )

    expected_features = [
        "age",
        "income",
        "department",
        "active",
    ]

    assert list(
        restored.feature_names_in_
    ) == expected_features

    assert restored.n_features_in_ == 4

    assert "customer_id" not in (
        restored.feature_names_in_
    )

    assert "target" not in (
        restored.feature_names_in_
    )


