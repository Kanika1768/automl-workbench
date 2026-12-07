import pandas as pd

from app.config import Settings
from app.models.dataset import Dataset

from app.utils.csv_reader import read_csv_dataframe
from app.utils.csv_validator import calculate_sha256

from app.utils.dataset_storage import (
    get_dataset_file_path,
    DatasetStorageError
)


class DatasetLoadError(RuntimeError):
    """Raised when a registered dataset cannot be loaded."""


class DatasetIntegrityError(DatasetLoadError):
    """Raised when a dataset differs from its stored metadata."""


def load_dataset_dataframe(
    dataset: Dataset,
    settings: Settings
) -> pd.DataFrame:
    """Load a registered dataset and verify its integrity."""

    try:
        file_path = get_dataset_file_path(
            dataset.storage_filename,
            settings
        )

        if not file_path.is_file():
            raise DatasetLoadError(
                "Dataset file is unavailable."
            )

        file_size = file_path.stat().st_size

        if file_size != dataset.file_size_bytes:
            raise DatasetIntegrityError(
                "Dataset file size does not match stored metadata."
            )

        if file_size > settings.max_dataset_size_bytes:
            raise DatasetLoadError(
                "Dataset exceeds the configured file size limit."
            )

        if (
            dataset.row_count > settings.max_dataset_rows
            or dataset.column_count > settings.max_dataset_columns
        ):
            raise DatasetLoadError(
                "Dataset exceeds the configured structural limits."
            )

        checksum = calculate_sha256(file_path)

        if checksum != dataset.sha256_checksum:
            raise DatasetIntegrityError(
                "Dataset checksum does not match stored metadata."
            )

        dataframe = read_csv_dataframe(file_path)

    except (
        OSError,
        ValueError,
        DatasetStorageError,
        pd.errors.ParserError
    ) as exc:
        raise DatasetLoadError(
            "Dataset file could not be loaded."
        ) from exc

    expected_shape = (
        dataset.row_count,
        dataset.column_count
    )

    if dataframe.shape != expected_shape:
        raise DatasetIntegrityError(
            "Dataset shape does not match stored metadata."
        )

    if dataframe.columns.tolist() != dataset.column_names:
        raise DatasetIntegrityError(
            "Dataset columns do not match stored metadata."
        )

    return dataframe