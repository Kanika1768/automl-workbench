import stat

from io import BytesIO

import pytest

from app.config import Settings

from app.utils.dataset_storage import (
    save_dataset_file,
    delete_dataset_file,
    get_dataset_file_path,
    validate_original_filename,
    DatasetStorageError,
    DatasetTooLargeError
)


VALID_CSV = b"name,age\nAlice,25\n"


@pytest.fixture
def settings(tmp_path):

    return Settings(
        dataset_storage_dir=tmp_path,
        max_dataset_size_mb=1,
        _env_file=None
    )


def test_save_dataset(settings):

    stored = save_dataset_file(
        BytesIO(VALID_CSV),
        "employees.csv",
        settings
    )

    assert stored.file_path.is_file()
    assert stored.file_path.read_bytes() == VALID_CSV
    assert stored.file_size_bytes == len(VALID_CSV)

    assert stat.S_IMODE(
        stored.file_path.stat().st_mode
    ) == 0o600


def test_duplicate_filenames(settings):

    first = save_dataset_file(
        BytesIO(VALID_CSV),
        "employees.csv",
        settings
    )

    second = save_dataset_file(
        BytesIO(VALID_CSV),
        "employees.csv",
        settings
    )

    assert first.storage_filename != second.storage_filename

    assert first.file_path.exists()
    assert second.file_path.exists()


@pytest.mark.parametrize(
    "filename,expected",
    [
        ("employees.csv", "employees.csv"),
        ("../../employees.csv", "employees.csv"),
        ("C:\\Users\\employees.csv", "employees.csv"),
        ("DATA.CSV", "DATA.CSV")
    ]
)
def test_filename_normalization(filename, expected):

    assert validate_original_filename(filename) == expected


@pytest.mark.parametrize(
    "filename",
    [
        None,
        "",
        " ",
        "..",
        "document.pdf",
        "bad\x00name.csv",
        "bad\nname.csv",
        "a" * 256 + ".csv"
    ]
)
def test_invalid_original_filename(filename):

    with pytest.raises(DatasetStorageError):

        validate_original_filename(filename)


@pytest.mark.parametrize(
    "filename",
    [
        "../secret.csv",
        "../../secret.csv",
        "/tmp/secret.csv",
        "employees.csv",
        "a" * 32 + ".pdf"
    ]
)
def test_invalid_storage_filename(settings, filename):

    with pytest.raises(DatasetStorageError):

        get_dataset_file_path(filename, settings)


def test_oversized_file_cleanup(settings):

    content = b"a" * (
        settings.max_dataset_size_bytes + 1
    )

    with pytest.raises(DatasetTooLargeError):

        save_dataset_file(
            BytesIO(content),
            "large.csv",
            settings
        )

    assert not list(
        settings.dataset_storage_path.iterdir()
    )


def test_empty_file_cleanup(settings):

    with pytest.raises(DatasetStorageError):

        save_dataset_file(
            BytesIO(b""),
            "empty.csv",
            settings
        )

    assert not list(
        settings.dataset_storage_path.iterdir()
    )


def test_exact_file_size_limit(settings):

    content = b"a" * settings.max_dataset_size_bytes

    stored = save_dataset_file(
        BytesIO(content),
        "boundary.csv",
        settings
    )

    assert stored.file_size_bytes == (
        settings.max_dataset_size_bytes
    )


def test_delete_dataset(settings):

    stored = save_dataset_file(
        BytesIO(VALID_CSV),
        "employees.csv",
        settings
    )

    delete_dataset_file(
        stored.storage_filename,
        settings
    )

    assert not stored.file_path.exists()


def test_repeated_deletion(settings):

    stored = save_dataset_file(
        BytesIO(VALID_CSV),
        "employees.csv",
        settings
    )

    delete_dataset_file(
        stored.storage_filename,
        settings
    )

    delete_dataset_file(
        stored.storage_filename,
        settings
    )

    assert not stored.file_path.exists()


def test_symbolic_link_rejected(settings, tmp_path):

    target = tmp_path / "private.txt"
    target.write_text("private data")

    storage_filename = "a" * 32 + ".csv"

    link = tmp_path / storage_filename
    link.symlink_to(target)

    with pytest.raises(DatasetStorageError):

        get_dataset_file_path(
            storage_filename,
            settings
        )

    assert target.read_text() == "private data"


def test_interrupted_upload_cleanup(settings):

    class BrokenStream:

        def __init__(self):
            self.calls = 0

        def read(self, size):

            self.calls += 1

            if self.calls == 1:
                return VALID_CSV

            raise OSError("Simulated read failure")

    with pytest.raises(OSError):

        save_dataset_file(
            BrokenStream(),
            "interrupted.csv",
            settings
        )

    assert not list(
        settings.dataset_storage_path.iterdir()
    )