from pathlib import Path
from types import SimpleNamespace

import pandas as pd
import pytest

from app.config import Settings

from app.utils.csv_validator import validate_csv

from app.utils.dataset_loader import (
    load_dataset_dataframe,
    DatasetLoadError,
    DatasetIntegrityError
)


VALID_CSV = (
    b"name,age,salary\n"
    b"Alice,25,50000\n"
    b"Bob,30,65000\n"
    b"Charlie,28,\n"
)


@pytest.fixture
def dataset_settings(tmp_path):

    return Settings(
        dataset_storage_dir=tmp_path,
        max_dataset_size_mb=1,
        max_dataset_rows=100,
        max_dataset_columns=10,
        _env_file=None
    )


@pytest.fixture
def stored_dataset(dataset_settings):

    filename = "a" * 32 + ".csv"

    path = (
        dataset_settings.dataset_storage_path
        / filename
    )

    path.write_bytes(VALID_CSV)

    metadata = validate_csv(
        path,
        dataset_settings
    )

    dataset = SimpleNamespace(
        storage_filename=filename,
        file_size_bytes=metadata.file_size_bytes,
        row_count=metadata.row_count,
        column_count=metadata.column_count,
        column_names=metadata.column_names,
        sha256_checksum=metadata.sha256_checksum
    )

    return dataset, path


def test_load_valid_dataset(
    stored_dataset,
    dataset_settings
):
    dataset, _ = stored_dataset

    dataframe = load_dataset_dataframe(
        dataset,
        dataset_settings
    )

    assert isinstance(dataframe, pd.DataFrame)
    assert dataframe.shape == (3, 3)

    assert dataframe.columns.tolist() == [
        "name",
        "age",
        "salary"
    ]

    assert dataframe["age"].tolist() == [
        25, 30, 28
    ]

    assert dataframe["salary"].isna().sum() == 1


def test_missing_dataset_file(
    stored_dataset,
    dataset_settings
):
    dataset, path = stored_dataset

    path.unlink()

    with pytest.raises(DatasetLoadError):

        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


def test_modified_file_size(
    stored_dataset,
    dataset_settings
):
    dataset, path = stored_dataset

    path.write_bytes(
        VALID_CSV + b"\n"
    )

    with pytest.raises(
        DatasetIntegrityError,
        match="file size"
    ):
        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


def test_modified_checksum(
    stored_dataset,
    dataset_settings
):
    dataset, path = stored_dataset

    modified = VALID_CSV.replace(
        b"50000",
        b"90000"
    )

    assert len(modified) == len(VALID_CSV)

    path.write_bytes(modified)

    with pytest.raises(
        DatasetIntegrityError,
        match="checksum"
    ):
        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


def test_incorrect_row_count(
    stored_dataset,
    dataset_settings
):
    dataset, _ = stored_dataset

    dataset.row_count += 1

    with pytest.raises(
        DatasetIntegrityError,
        match="shape"
    ):
        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


def test_incorrect_column_count(
    stored_dataset,
    dataset_settings
):
    dataset, _ = stored_dataset

    dataset.column_count += 1

    with pytest.raises(
        DatasetIntegrityError,
        match="shape"
    ):
        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


def test_incorrect_column_names(
    stored_dataset,
    dataset_settings
):
    dataset, _ = stored_dataset

    dataset.column_names = [
        "name",
        "age",
        "income"
    ]

    with pytest.raises(
        DatasetIntegrityError,
        match="columns"
    ):
        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


@pytest.mark.parametrize(
    "filename",
    [
        "../outside.csv",
        "/tmp/outside.csv",
        "invalid.csv"
    ]
)
def test_invalid_storage_filename(
    stored_dataset,
    dataset_settings,
    filename
):
    dataset, _ = stored_dataset

    dataset.storage_filename = filename

    with pytest.raises(DatasetLoadError):

        load_dataset_dataframe(
            dataset,
            dataset_settings
        )


@pytest.mark.parametrize(
    "setting,value",
    [
        ("max_dataset_rows", 2),
        ("max_dataset_columns", 2)
    ]
)
def test_configured_structural_limits(
    stored_dataset,
    dataset_settings,
    setting,
    value
):
    dataset, _ = stored_dataset

    restricted_settings = (
        dataset_settings.model_copy(
            update={setting: value}
        )
    )

    with pytest.raises(
        DatasetLoadError,
        match="structural limits"
    ):
        load_dataset_dataframe(
            dataset,
            restricted_settings
        )


def test_consistent_type_inference(
    tmp_path,
    dataset_settings
):
    filename = "b" * 32 + ".csv"

    path = tmp_path / filename

    path.write_text(
        "id,value\n"
        "1,100\n"
        "2,200\n"
        "3,Unknown\n",
        encoding="utf-8"
    )

    metadata = validate_csv(
        path,
        dataset_settings
    )

    dataset = SimpleNamespace(
        storage_filename=filename,
        file_size_bytes=metadata.file_size_bytes,
        row_count=metadata.row_count,
        column_count=metadata.column_count,
        column_names=metadata.column_names,
        sha256_checksum=metadata.sha256_checksum
    )

    dataframe = load_dataset_dataframe(
        dataset,
        dataset_settings
    )

    preview = dataframe.head(2)

    assert preview["value"].tolist() == [
        "100",
        "200"
    ]

    assert str(dataframe["value"].dtype) == (
        metadata.column_types["value"]
    )

    assert preview["value"].dtype == (
        dataframe["value"].dtype
    )