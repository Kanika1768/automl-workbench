import os
import re
import uuid

from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from app.config import Settings


CHUNK_SIZE = 1024 * 1024

STORAGE_FILENAME_PATTERN = re.compile(
    r"[0-9a-f]{32}\.csv"
)


class DatasetStorageError(ValueError):
    """Raised when dataset storage validation fails."""


class DatasetTooLargeError(DatasetStorageError):
    """Raised when an uploaded file exceeds the size limit."""


@dataclass(frozen=True)
class StoredDatasetFile:
    """Information about a successfully stored file."""

    original_filename: str
    storage_filename: str
    file_path: Path
    file_size_bytes: int


def validate_original_filename(
    filename: str | None
) -> str:
    """Validate the client-provided filename."""

    if not filename:
        raise DatasetStorageError(
            "A filename is required."
        )

    # Handle both Windows and Unix path separators.
    filename = filename.replace("\\", "/")
    filename = filename.rsplit("/", 1)[-1].strip()

    if not filename or filename in {".", ".."}:
        raise DatasetStorageError(
            "Invalid filename."
        )

    if len(filename) > 255:
        raise DatasetStorageError(
            "Filename exceeds the maximum allowed length."
        )

    if any(
        ord(character) < 32 or ord(character) == 127
        for character in filename
    ):
        raise DatasetStorageError(
            "Filename contains invalid characters."
        )

    if Path(filename).suffix.lower() != ".csv":
        raise DatasetStorageError(
            "Only CSV files are supported."
        )

    return filename


def get_dataset_file_path(
    storage_filename: str,
    settings: Settings
) -> Path:
    """Resolve a trusted internal dataset filename."""

    if not STORAGE_FILENAME_PATTERN.fullmatch(
        storage_filename
    ):
        raise DatasetStorageError(
            "Invalid dataset storage filename."
        )

    storage_root = settings.dataset_storage_path

    file_path = storage_root / storage_filename

    if file_path.is_symlink():
        raise DatasetStorageError(
            "Invalid dataset storage path."
        )

    if file_path.resolve().parent != storage_root:
        raise DatasetStorageError(
            "Invalid dataset storage path."
        )

    return file_path


def save_dataset_file(
    source: BinaryIO,
    original_filename: str | None,
    settings: Settings
) -> StoredDatasetFile:
    """Store an uploaded file with a bounded copy."""

    original_filename = validate_original_filename(
        original_filename
    )

    storage_root = settings.dataset_storage_path

    storage_root.mkdir(
        parents=True,
        exist_ok=True,
        mode=0o700
    )

    storage_filename = f"{uuid.uuid4().hex}.csv"

    file_path = get_dataset_file_path(
        storage_filename,
        settings
    )

    file_size = 0
    file_created = False

    try:
        # Exclusive creation prevents overwriting files.
        # Only the operating-system owner can read/write.
        with open(
            file_path,
            "xb",
            opener=lambda path, flags: os.open(
                path,
                flags,
                0o600
            )
        ) as destination:

            file_created = True

            while chunk := source.read(CHUNK_SIZE):

                file_size += len(chunk)

                if file_size > settings.max_dataset_size_bytes:
                    raise DatasetTooLargeError(
                        "CSV exceeds the maximum allowed file size."
                    )

                destination.write(chunk)

            if file_size == 0:
                raise DatasetStorageError(
                    "Uploaded CSV file is empty."
                )

    except BaseException:

        if file_created:
            file_path.unlink(missing_ok=True)

        raise

    return StoredDatasetFile(
        original_filename=original_filename,
        storage_filename=storage_filename,
        file_path=file_path,
        file_size_bytes=file_size
    )


def delete_dataset_file(
    storage_filename: str,
    settings: Settings
) -> None:
    """Delete a stored dataset using its internal filename."""

    file_path = get_dataset_file_path(
        storage_filename,
        settings
    )

    file_path.unlink(missing_ok=True)