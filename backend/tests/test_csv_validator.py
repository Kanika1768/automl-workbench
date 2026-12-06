import hashlib

import pytest

from app.config import Settings

from app.utils.csv_validator import (
    validate_csv,
    calculate_sha256,
    CSVValidationError
)


@pytest.fixture
def settings(tmp_path):

    return Settings(
        dataset_storage_dir=tmp_path,
        max_dataset_size_mb=1,
        max_dataset_rows=5,
        max_dataset_columns=4,
        _env_file=None
    )


def test_valid_csv(tmp_path, settings):

    content = (
        b"name,age,salary\n"
        b"Alice,25,50000.5\n"
        b"Bob,30,65000.0\n"
    )

    path = tmp_path / "employees.csv"
    path.write_bytes(content)

    metadata = validate_csv(path, settings)

    assert metadata.row_count == 2
    assert metadata.column_count == 3
    assert metadata.file_size_bytes == len(content)

    assert metadata.column_names == [
        "name", "age", "salary"
    ]

    assert metadata.column_types["age"] == "int64"
    assert metadata.column_types["salary"] == "float64"

    assert metadata.sha256_checksum == (
        hashlib.sha256(content).hexdigest()
    )


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"name,age\n",
        b"name,name\nAlice,Bob\n",
        b"name,\nAlice,25\n",
        b"name,age\nAlice\n",
        b"name,age\nAlice,25,extra\n",
        b'name,age\n"Alice,25\n',
        b"name,age\nAli\x00ce,25\n",
        b"name,age\n\xff,25\n"
    ]
)
def test_invalid_csv(tmp_path, settings, content):

    path = tmp_path / "invalid.csv"
    path.write_bytes(content)

    with pytest.raises(CSVValidationError):

        validate_csv(path, settings)


def test_row_limit(tmp_path, settings):

    path = tmp_path / "rows.csv"

    path.write_text(
        "age\n1\n2\n3\n4\n5\n6\n",
        encoding="utf-8"
    )

    with pytest.raises(
        CSVValidationError,
        match="maximum allowed rows"
    ):

        validate_csv(path, settings)


def test_column_limit(tmp_path, settings):

    path = tmp_path / "columns.csv"

    path.write_text(
        "a,b,c,d,e\n1,2,3,4,5\n",
        encoding="utf-8"
    )

    with pytest.raises(
        CSVValidationError,
        match="maximum allowed columns"
    ):

        validate_csv(path, settings)


def test_file_size_limit(tmp_path, settings):

    path = tmp_path / "large.csv"

    path.write_bytes(
        b"a" * (settings.max_dataset_size_bytes + 1)
    )

    with pytest.raises(
        CSVValidationError,
        match="maximum allowed file size"
    ):

        validate_csv(path, settings)


def test_missing_file(tmp_path, settings):

    with pytest.raises(CSVValidationError):

        validate_csv(
            tmp_path / "missing.csv",
            settings
        )


def test_invalid_extension(tmp_path, settings):

    path = tmp_path / "data.txt"
    path.write_bytes(b"name,age\nAlice,25\n")

    with pytest.raises(CSVValidationError):

        validate_csv(path, settings)


def test_utf8_bom(tmp_path, settings):

    path = tmp_path / "bom.csv"

    path.write_text(
        "name,age\nAlice,25\n",
        encoding="utf-8-sig"
    )

    metadata = validate_csv(path, settings)

    assert metadata.column_names == ["name", "age"]
    assert metadata.row_count == 1


def test_quoted_comma(tmp_path, settings):

    path = tmp_path / "quoted.csv"

    path.write_text(
        'name,city\nAlice,"Mumbai, India"\n',
        encoding="utf-8"
    )

    metadata = validate_csv(path, settings)

    assert metadata.row_count == 1
    assert metadata.column_count == 2


def test_missing_cell_accepted(tmp_path, settings):

    path = tmp_path / "missing.csv"

    path.write_text(
        "name,age\nAlice,25\nBob,\n",
        encoding="utf-8"
    )

    metadata = validate_csv(path, settings)

    assert metadata.row_count == 2


def test_checksum(tmp_path):

    path = tmp_path / "checksum.csv"

    content = b"name,age\nAlice,25\n"

    path.write_bytes(content)

    assert calculate_sha256(path) == (
        hashlib.sha256(content).hexdigest()
    )


def test_exact_row_and_column_limits(
    tmp_path,
    settings
):

    path = tmp_path / "boundary.csv"

    path.write_text(
        "a,b,c,d\n" + "1,2,3,4\n" * 5,
        encoding="utf-8"
    )

    metadata = validate_csv(path, settings)

    assert metadata.row_count == 5
    assert metadata.column_count == 4