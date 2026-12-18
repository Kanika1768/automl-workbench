
import hashlib
import logging
import os
import re
import stat
import uuid

from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import joblib
import hmac

from contextlib import contextmanager

from sklearn.base import is_classifier
from sklearn.exceptions import NotFittedError
from sklearn.pipeline import Pipeline
from sklearn.utils.validation import check_is_fitted

from app.config import Settings


logger = logging.getLogger(__name__)


CHUNK_SIZE = 1024 * 1024

MODEL_FILENAME_PATTERN = re.compile(
    r"[0-9a-f]{32}\.joblib"
)

CHECKSUM_PATTERN = re.compile(
    r"[0-9a-f]{64}"
)


# ============================================================
# Model artifact exceptions
# ============================================================


class ModelStorageError(RuntimeError):
    """Base exception for model artifact storage failures."""


class InvalidModelPipelineError(ModelStorageError):
    """Raised when a pipeline is invalid or unfitted."""


class ModelArtifactTooLargeError(ModelStorageError):
    """Raised when an artifact exceeds its size limit."""


class ModelArtifactNotFoundError(ModelStorageError):
    """Raised when a stored artifact does not exist."""


class ModelArtifactIntegrityError(ModelStorageError):
    """Raised when artifact integrity verification fails."""


class ModelSerializationError(ModelStorageError):
    """Raised when model serialization fails."""


class ModelDeserializationError(ModelStorageError):
    """Raised when model deserialization fails."""


# ============================================================
# Artifact metadata
# ============================================================


@dataclass(frozen=True)
class StoredModelArtifact:
    """Metadata describing a successfully stored model."""

    artifact_filename: str

    file_path: Path

    artifact_size_bytes: int

    artifact_checksum: str

    serialization_format: str = "joblib"


# ============================================================
# Storage path validation
# ============================================================


def get_model_storage_root(
    settings: Settings,
) -> Path:
    """Return a dedicated model artifact storage directory."""

    model_root = settings.model_storage_path
    dataset_root = settings.dataset_storage_path

    if (
        model_root == dataset_root
        or model_root in dataset_root.parents
        or dataset_root in model_root.parents
    ):
        raise ModelStorageError(
            "Model and dataset storage directories "
            "must be separate."
        )

    return model_root


def get_model_file_path(
    artifact_filename: str,
    settings: Settings,
) -> Path:
    """Resolve a validated internal artifact filename."""

    if (
        not isinstance(artifact_filename, str)
        or not MODEL_FILENAME_PATTERN.fullmatch(
            artifact_filename
        )
    ):
        raise ModelStorageError(
            "Invalid model artifact filename."
        )

    storage_root = get_model_storage_root(
        settings
    )

    file_path = storage_root / artifact_filename

    if file_path.is_symlink():
        raise ModelStorageError(
            "Symbolic links are not permitted "
            "for model artifacts."
        )

    if file_path.resolve().parent != storage_root:
        raise ModelStorageError(
            "Invalid model artifact storage path."
        )

    return file_path


# ============================================================
# Fitted pipeline validation
# ============================================================


def validate_fitted_pipeline(
    pipeline: Pipeline,
) -> None:
    """Require a fitted classification pipeline."""

    if not isinstance(pipeline, Pipeline):
        raise InvalidModelPipelineError(
            "A Scikit-learn pipeline is required."
        )

    if not pipeline.steps:
        raise InvalidModelPipelineError(
            "The model pipeline is empty."
        )

    if (
        len(pipeline.steps) != 2
        or list(pipeline.named_steps)
        != ["preprocessor", "model"]
    ):
        raise InvalidModelPipelineError(
            "The pipeline must contain the "
            "preprocessor and model steps."
        )

    preprocessor = pipeline.named_steps[
        "preprocessor"
    ]

    estimator = pipeline.named_steps["model"]

    if not is_classifier(estimator):
        raise InvalidModelPipelineError(
            "Only classification pipelines "
            "are supported."
        )

    try:
        check_is_fitted(preprocessor)
        check_is_fitted(estimator)
        check_is_fitted(pipeline)

    except (NotFittedError, TypeError) as exc:
        raise InvalidModelPipelineError(
            "The complete model pipeline "
            "must be fitted before storage."
        ) from exc

    classes = getattr(
        estimator,
        "classes_",
        None,
    )

    if classes is None or not (
        2 <= len(classes) <= 100
    ):
        raise InvalidModelPipelineError(
            "The fitted classifier must contain "
            "between 2 and 100 classes."
        )


# ============================================================
# Artifact integrity helpers
# ============================================================


def calculate_artifact_checksum(
    source: BinaryIO,
) -> str:
    """Calculate SHA-256 using bounded memory."""

    checksum = hashlib.sha256()

    source.seek(0)

    while chunk := source.read(CHUNK_SIZE):
        checksum.update(chunk)

    source.seek(0)

    return checksum.hexdigest()


def validate_artifact_metadata(
    artifact_size_bytes: int,
    artifact_checksum: str,
    settings: Settings,
) -> None:
    """Validate expected artifact integrity metadata."""

    if (
        type(artifact_size_bytes) is not int
        or artifact_size_bytes <= 0
    ):
        raise ModelArtifactIntegrityError(
            "Invalid model artifact size."
        )

    if (
        artifact_size_bytes
        > settings.max_model_size_bytes
    ):
        raise ModelArtifactTooLargeError(
            "Model artifact exceeds the "
            "maximum allowed file size."
        )

    if (
        not isinstance(artifact_checksum, str)
        or not CHECKSUM_PATTERN.fullmatch(
            artifact_checksum
        )
    ):
        raise ModelArtifactIntegrityError(
            "Invalid model artifact checksum."
        )

# ============================================================
# Bounded artifact writer
# ============================================================


class BoundedArtifactWriter:
    """Prevent serialization from exceeding the size limit."""

    def __init__(
        self,
        destination: BinaryIO,
        max_size_bytes: int,
    ):
        self.destination = destination
        self.max_size_bytes = max_size_bytes
        self.bytes_written = 0

    def write(self, data) -> int:
        data_size = memoryview(data).nbytes

        if (
            self.bytes_written + data_size
            > self.max_size_bytes
        ):
            raise ModelArtifactTooLargeError(
                "Model artifact exceeds the "
                "maximum allowed file size."
            )

        written = self.destination.write(data)

        if written != data_size:
            raise OSError(
                "Incomplete model artifact write."
            )

        self.bytes_written += written

        return written

    def flush(self) -> None:
        self.destination.flush()

    def tell(self) -> int:
        return self.destination.tell()


# ============================================================
# Model artifact serialization
# ============================================================


def save_model_artifact(
    pipeline: Pipeline,
    settings: Settings,
) -> StoredModelArtifact:
    """Serialize and store a complete fitted ML pipeline."""

    validate_fitted_pipeline(pipeline)

    storage_root = get_model_storage_root(
        settings
    )

    artifact_filename = (
        f"{uuid.uuid4().hex}.joblib"
    )

    file_path = get_model_file_path(
        artifact_filename,
        settings,
    )

    file_created = False

    try:
        storage_root.mkdir(
            parents=True,
            exist_ok=True,
            mode=0o700,
        )

        # Exclusive creation prevents overwriting.
        # O_NOFOLLOW rejects symbolic links.
        with open(
            file_path,
            "x+b",
            opener=lambda path, flags: os.open(
                path,
                flags | os.O_NOFOLLOW,
                0o600,
            ),
        ) as destination:

            file_created = True

            writer = BoundedArtifactWriter(
                destination=destination,
                max_size_bytes=(
                    settings.max_model_size_bytes
                ),
            )

            # Save preprocessing and estimator together.
            joblib.dump(
                pipeline,
                writer,
                compress=0,
            )

            destination.flush()

            file_size = os.fstat(
                destination.fileno()
            ).st_size

            if file_size <= 0:
                raise ModelSerializationError(
                    "Serialized model artifact is empty."
                )

            if (
                file_size
                > settings.max_model_size_bytes
            ):
                raise ModelArtifactTooLargeError(
                    "Model artifact exceeds the "
                    "maximum allowed file size."
                )

            artifact_checksum = (
                calculate_artifact_checksum(
                    destination
                )
            )

            validate_artifact_metadata(
                artifact_size_bytes=file_size,
                artifact_checksum=artifact_checksum,
                settings=settings,
            )

            os.fsync(destination.fileno())

        return StoredModelArtifact(
            artifact_filename=artifact_filename,
            file_path=file_path,
            artifact_size_bytes=file_size,
            artifact_checksum=artifact_checksum,
        )

    except BaseException as exc:

        if file_created:
            try:
                file_path.unlink(missing_ok=True)

            except OSError:
                logger.error(
                    "Failed to clean up an incomplete "
                    "model artifact."
                )

        if isinstance(
            exc,
            (
                ModelStorageError,
                MemoryError,
                KeyboardInterrupt,
                SystemExit,
            ),
        ):
            raise

        if not isinstance(exc, Exception):
            raise

        logger.warning(
            "Model serialization failed (%s).",
            type(exc).__name__,
        )

        raise ModelSerializationError(
            "The trained model could not be serialized."
        ) from exc


# ============================================================
# Secure artifact opening
# ============================================================


@contextmanager
def open_verified_model_artifact(
    artifact_filename: str,
    artifact_size_bytes: int,
    artifact_checksum: str,
    settings: Settings,
):
    """Open and verify a trusted model artifact."""

    validate_artifact_metadata(
        artifact_size_bytes=artifact_size_bytes,
        artifact_checksum=artifact_checksum,
        settings=settings,
    )

    file_path = get_model_file_path(
        artifact_filename,
        settings,
    )

    try:
        source = open(
            file_path,
            "rb",
            opener=lambda path, flags: os.open(
                path,
                flags
                | os.O_NOFOLLOW
                | os.O_NONBLOCK,
            ),
        )

    except FileNotFoundError as exc:
        raise ModelArtifactNotFoundError(
            "Model artifact does not exist."
        ) from exc

    except OSError as exc:
        raise ModelStorageError(
            "Model artifact could not be opened."
        ) from exc

    with source:

        try:
            file_info = os.fstat(
                source.fileno()
            )

            if not stat.S_ISREG(
                file_info.st_mode
            ):
                raise ModelArtifactIntegrityError(
                    "Model artifact must be "
                    "a regular file."
                )

            if (
                file_info.st_size
                > settings.max_model_size_bytes
            ):
                raise ModelArtifactTooLargeError(
                    "Model artifact exceeds the "
                    "maximum allowed file size."
                )

            if (
                file_info.st_size
                != artifact_size_bytes
            ):
                raise ModelArtifactIntegrityError(
                    "Model artifact size does not "
                    "match the registered metadata."
                )

            actual_checksum = (
                calculate_artifact_checksum(
                    source
                )
            )

            if not hmac.compare_digest(
                actual_checksum,
                artifact_checksum,
            ):
                raise ModelArtifactIntegrityError(
                    "Model artifact checksum "
                    "verification failed."
                )

            final_file_info = os.fstat(
                source.fileno()
            )

            if (
                final_file_info.st_size
                != file_info.st_size
                or final_file_info.st_mtime_ns
                != file_info.st_mtime_ns
                or final_file_info.st_ctime_ns
                != file_info.st_ctime_ns
            ):
                raise ModelArtifactIntegrityError(
                    "Model artifact changed "
                    "during verification."
                )

        except OSError as exc:
            raise ModelStorageError(
                "Model artifact could not be verified."
            ) from exc

        yield source


# ============================================================
# Artifact integrity verification
# ============================================================


def verify_model_artifact(
    artifact_filename: str,
    artifact_size_bytes: int,
    artifact_checksum: str,
    settings: Settings,
) -> None:
    """Verify artifact integrity without deserialization."""

    with open_verified_model_artifact(
        artifact_filename=artifact_filename,
        artifact_size_bytes=artifact_size_bytes,
        artifact_checksum=artifact_checksum,
        settings=settings,
    ):
        pass


# ============================================================
# Trusted model deserialization
# ============================================================


def load_model_artifact(
    artifact_filename: str,
    artifact_size_bytes: int,
    artifact_checksum: str,
    settings: Settings,
) -> Pipeline:
    """Restore a verified application-generated pipeline.

    Never use this function to deserialize arbitrary
    user-uploaded Joblib or Pickle files.
    """

    with open_verified_model_artifact(
        artifact_filename=artifact_filename,
        artifact_size_bytes=artifact_size_bytes,
        artifact_checksum=artifact_checksum,
        settings=settings,
    ) as source:

        try:
            pipeline = joblib.load(
                source,
                mmap_mode=None,
            )

        except MemoryError:
            raise

        except Exception as exc:
            logger.warning(
                "Model deserialization failed (%s).",
                type(exc).__name__,
            )

            raise ModelDeserializationError(
                "The stored model could not "
                "be deserialized."
            ) from exc

        try:
            validate_fitted_pipeline(
                pipeline
            )

        except InvalidModelPipelineError as exc:
            raise ModelDeserializationError(
                "The stored artifact does not "
                "contain a valid fitted "
                "classification pipeline."
            ) from exc

        return pipeline


# ============================================================
# Model artifact deletion
# ============================================================


def delete_model_artifact(
    artifact_filename: str,
    settings: Settings,
) -> None:
    """Delete a stored model artifact safely.

    Missing artifacts are treated as already deleted.
    """

    file_path = get_model_file_path(
        artifact_filename,
        settings,
    )

    try:
        file_info = file_path.lstat()

        if not stat.S_ISREG(
            file_info.st_mode
        ):
            raise ModelStorageError(
                "Only regular model artifact "
                "files can be deleted."
            )

        file_path.unlink(
            missing_ok=True
        )

    except FileNotFoundError:
        return

    except OSError as exc:
        raise ModelStorageError(
            "Model artifact could not be deleted."
        ) from exc


