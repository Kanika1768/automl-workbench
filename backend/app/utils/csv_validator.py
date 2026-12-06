import csv
import hashlib

from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from app.config import Settings


class CSVValidationError(ValueError):
    """Raised when an uploaded CSV is invalid."""


@dataclass(frozen=True)
class CSVMetadata:
    """Metadata extracted from a validated CSV file."""

    file_size_bytes: int
    row_count: int
    column_count: int
    column_names: list[str]
    column_types: dict[str, str]
    sha256_checksum: str


def calculate_sha256(file_path: Path) -> str:
    """Calculate SHA-256 without loading the entire file."""

    checksum = hashlib.sha256()

    with file_path.open("rb") as file:
        while chunk := file.read(1024 * 1024):
            checksum.update(chunk)

    return checksum.hexdigest()


def validate_csv_structure(
    file_path: Path,
    settings: Settings
) -> tuple[list[str], int]:
    """Validate CSV headers, records and configured limits."""

    try:
        with file_path.open(
            "r",
            encoding="utf-8-sig",
            newline=""
        ) as file:

            reader = csv.reader(
                file,
                delimiter=",",
                strict=True
            )

            headers = next(reader, None)

            if not headers:
                raise CSVValidationError(
                    "CSV file must contain a header row."
                )

            if len(headers) > settings.max_dataset_columns:
                raise CSVValidationError(
                    "CSV exceeds the maximum allowed columns."
                )

            if any("\x00" in header for header in headers):
                raise CSVValidationError(
                    "CSV contains invalid null characters."
                )

            if any(not header.strip() for header in headers):
                raise CSVValidationError(
                    "CSV contains empty column names."
                )

            if len(set(headers)) != len(headers):
                raise CSVValidationError(
                    "CSV contains duplicate column names."
                )

            column_count = len(headers)
            row_count = 0

            for row in reader:

                # Ignore completely empty physical records.
                if not row:
                    continue

                if len(row) != column_count:
                    raise CSVValidationError(
                        f"Invalid column count near CSV line "
                        f"{reader.line_num}."
                    )

                if any("\x00" in value for value in row):
                    raise CSVValidationError(
                        "CSV contains invalid null characters."
                    )

                row_count += 1

                if row_count > settings.max_dataset_rows:
                    raise CSVValidationError(
                        "CSV exceeds the maximum allowed rows."
                    )

            if row_count == 0:
                raise CSVValidationError(
                    "CSV must contain at least one data row."
                )

            return headers, row_count

    except UnicodeDecodeError as exc:
        raise CSVValidationError(
            "CSV must use UTF-8 encoding."
        ) from exc

    except csv.Error as exc:
        raise CSVValidationError(
            "CSV contains invalid or unsupported formatting."
        ) from exc


def validate_csv(
    file_path: Path,
    settings: Settings
) -> CSVMetadata:
    """Validate a CSV and extract its metadata."""

    if not file_path.is_file():
        raise CSVValidationError(
            "CSV file does not exist."
        )

    if file_path.suffix.lower() != ".csv":
        raise CSVValidationError(
            "Only CSV files are supported."
        )

    file_size = file_path.stat().st_size

    if file_size == 0:
        raise CSVValidationError(
            "CSV file is empty."
        )

    if file_size > settings.max_dataset_size_bytes:
        raise CSVValidationError(
            "CSV exceeds the maximum allowed file size."
        )

    headers, row_count = validate_csv_structure(
        file_path,
        settings
    )

    try:
        dataframe = pd.read_csv(
            file_path,
            encoding="utf-8-sig",
            sep=",",
            on_bad_lines="error",
            low_memory=False
        )

    except (
        pd.errors.EmptyDataError,
        pd.errors.ParserError,
        UnicodeDecodeError,
        ValueError
    ) as exc:
        raise CSVValidationError(
            "CSV could not be parsed successfully."
        ) from exc

    if dataframe.shape != (row_count, len(headers)):
        raise CSVValidationError(
            "CSV structure does not match parsed dataset."
        )

    if dataframe.columns.tolist() != headers:
        raise CSVValidationError(
            "CSV column names changed during parsing."
        )

    column_types = {
        column: str(dtype)
        for column, dtype in dataframe.dtypes.items()
    }

    return CSVMetadata(
        file_size_bytes=file_size,
        row_count=row_count,
        column_count=len(headers),
        column_names=headers,
        column_types=column_types,
        sha256_checksum=calculate_sha256(file_path)
    )