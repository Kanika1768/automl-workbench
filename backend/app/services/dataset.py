import logging
import math

from pathlib import Path
from typing import BinaryIO
from uuid import UUID

import numpy as np
import pandas as pd

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.dataset import Dataset

from app.schemas.dataset import (
    DatasetResponse,
    DatasetListResponse,
    DatasetPreviewResponse,
    CellValue
)

from app.utils.csv_validator import validate_csv

from app.utils.dataset_storage import (
    save_dataset_file,
    delete_dataset_file
)
from app.utils.dataset_loader import (
    load_dataset_dataframe,
    DatasetLoadError
)
from sqlalchemy.exc import IntegrityError
from app.models.experiment import Experiment

logger = logging.getLogger(__name__)


class DatasetNotFoundError(LookupError):
    """Raised when an owned dataset cannot be found."""


class DatasetFileUnavailableError(RuntimeError):
    """Raised when a stored dataset cannot be accessed."""


def cleanup_dataset_file(
    storage_filename: str,
    settings: Settings
) -> None:
    """Attempt cleanup without masking the original error."""

    try:
        delete_dataset_file(
            storage_filename,
            settings
        )

    except Exception:
        logger.exception(
            "Dataset file cleanup failed."
        )


def create_dataset(
    db: Session,
    user_id: UUID,
    source: BinaryIO,
    original_filename: str | None,
    settings: Settings
) -> DatasetResponse:
    """Store, validate and register an uploaded dataset."""

    stored = save_dataset_file(
        source=source,
        original_filename=original_filename,
        settings=settings
    )

    try:
        metadata = validate_csv(
            stored.file_path,
            settings
        )

        dataset = Dataset(
            user_id=user_id,
            name=Path(stored.original_filename).stem,
            original_filename=stored.original_filename,
            storage_filename=stored.storage_filename,
            file_size_bytes=metadata.file_size_bytes,
            row_count=metadata.row_count,
            column_count=metadata.column_count,
            column_names=metadata.column_names,
            column_types=metadata.column_types,
            sha256_checksum=metadata.sha256_checksum
        )

        db.add(dataset)
        db.flush()
        db.refresh(dataset)

        response = DatasetResponse.model_validate(
            dataset
        )

    except Exception:

        try:
            db.rollback()

        finally:
            cleanup_dataset_file(
                stored.storage_filename,
                settings
            )

        raise

    try:
        db.commit()

    except Exception:
        db.rollback()

        # A connection failure during commit may leave
        # the transaction outcome uncertain.
        # Preserve the file for later reconciliation.
        logger.exception(
            "Dataset commit failed; storage reconciliation "
            "may be required."
        )

        raise

    return response


def get_owned_dataset(
    db: Session,
    user_id: UUID,
    dataset_id: UUID,
    lock: bool = False
) -> Dataset:
    """Retrieve a dataset belonging to the current user."""

    statement = select(Dataset).where(
        Dataset.id == dataset_id,
        Dataset.user_id == user_id
    )

    if lock:
        statement = statement.with_for_update()

    dataset = db.scalar(statement)

    if dataset is None:
        raise DatasetNotFoundError(
            "Dataset not found."
        )

    return dataset


def get_dataset(
    db: Session,
    user_id: UUID,
    dataset_id: UUID
) -> DatasetResponse:
    """Return metadata for an owned dataset."""

    dataset = get_owned_dataset(
        db,
        user_id,
        dataset_id
    )

    return DatasetResponse.model_validate(
        dataset
    )


def list_datasets(
    db: Session,
    user_id: UUID,
    limit: int = 20,
    offset: int = 0
) -> DatasetListResponse:
    """Return paginated datasets owned by a user."""

    if not 1 <= limit <= 100:
        raise ValueError(
            "Limit must be between 1 and 100."
        )

    if offset < 0:
        raise ValueError(
            "Offset cannot be negative."
        )

    total = db.scalar(
        select(func.count())
        .select_from(Dataset)
        .where(Dataset.user_id == user_id)
    )

    statement = (
        select(Dataset)
        .where(Dataset.user_id == user_id)
        .order_by(
            Dataset.created_at.desc(),
            Dataset.id.desc()
        )
        .limit(limit)
        .offset(offset)
    )

    datasets = db.scalars(statement).all()

    return DatasetListResponse(
        datasets=[
            DatasetResponse.model_validate(dataset)
            for dataset in datasets
        ],
        total=total or 0,
        limit=limit,
        offset=offset
    )


def normalize_cell_value(value) -> CellValue:
    """Convert Pandas/NumPy values into JSON-safe values."""

    if pd.isna(value):
        return None

    if isinstance(value, np.generic):
        value = value.item()

    if isinstance(value, bool):
        return value

    if isinstance(value, int):
        return value

    if isinstance(value, float):

        if not math.isfinite(value):
            return None

        return value

    if isinstance(value, str):
        return value

    return str(value)


def preview_dataset(
    db: Session,
    user_id: UUID,
    dataset_id: UUID,
    settings: Settings,
    rows: int | None = None
) -> DatasetPreviewResponse:
    """Return a bounded preview of an owned dataset."""

    if rows is None:
        rows = settings.default_preview_rows

    if not 1 <= rows <= settings.max_preview_rows:
        raise ValueError(
            "Invalid number of preview rows."
        )

    dataset = get_owned_dataset(
        db,
        user_id,
        dataset_id
    )

    try:
        dataframe = load_dataset_dataframe(
            dataset,
            settings
        )

    except DatasetLoadError as exc:
        raise DatasetFileUnavailableError(
            "Dataset file is unavailable."
        ) from exc

    preview = dataframe.head(rows)

    preview_rows = [
        [
            normalize_cell_value(value)
            for value in row
        ]
        for row in preview.itertuples(
            index=False,
            name=None
        )
    ]

    return DatasetPreviewResponse(
        dataset_id=dataset.id,
        columns=dataset.column_names,
        rows=preview_rows,
        total_rows=dataset.row_count,
        preview_rows=len(preview_rows)
    )


def delete_dataset(
    db: Session,
    user_id: UUID,
    dataset_id: UUID,
    settings: Settings,
) -> None:
    """Delete an owned dataset only when it is not in use."""

    try:
        dataset = get_owned_dataset(
            db=db,
            user_id=user_id,
            dataset_id=dataset_id,
            lock=True,
        )

        storage_filename = dataset.storage_filename

        has_experiments = db.scalar(
            select(
                select(Experiment.id)
                .where(
                    Experiment.dataset_id == dataset.id
                )
                .exists()
            )
        )

        if has_experiments:
            raise DatasetInUseError(
                "Cannot delete a dataset referenced "
                "by existing experiments."
            )

        db.delete(dataset)
        db.commit()

    except IntegrityError as exc:
        db.rollback()

        original_error = exc.orig

        sqlstate = getattr(
            original_error,
            "sqlstate",
            None,
        )

        diagnostic = getattr(
            original_error,
            "diag",
            None,
        )

        constraint_name = getattr(
            diagnostic,
            "constraint_name",
            None,
        )

        if (
            sqlstate == "23503"
            and constraint_name
            == "experiments_dataset_id_fkey"
        ):
            raise DatasetInUseError(
                "Cannot delete a dataset referenced "
                "by existing experiments."
            ) from exc

        raise

    except Exception:
        db.rollback()
        raise

    # Remove the stored file only after a successful
    # database commit.
    cleanup_dataset_file(
        storage_filename,
        settings,
    )

class DatasetInUseError(RuntimeError):
    """Raised when a dataset is referenced by experiments."""