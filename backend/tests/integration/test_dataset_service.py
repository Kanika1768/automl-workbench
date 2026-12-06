from io import BytesIO
from uuid import uuid4

import pytest

from sqlalchemy import select, func

from app.config import Settings
from app.models.user import User
from app.models.dataset import Dataset

from app.services.dataset import (
    create_dataset,
    get_dataset,
    list_datasets,
    preview_dataset,
    delete_dataset,
    DatasetNotFoundError,
    DatasetFileUnavailableError
)

from app.utils.csv_validator import CSVValidationError

from app.utils.dataset_storage import (
    DatasetStorageError,
    DatasetTooLargeError
)


pytestmark = pytest.mark.integration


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
        default_preview_rows=2,
        max_preview_rows=5,
        _env_file=None
    )


@pytest.fixture
def owner(db_session):

    user = User(
        full_name="Dataset Owner",
        email=f"{uuid4().hex}@example.com",
        hashed_password="test-placeholder-hash",
        is_active=True
    )

    db_session.add(user)
    db_session.flush()

    return user


@pytest.fixture
def other_user(db_session):

    user = User(
        full_name="Other User",
        email=f"{uuid4().hex}@example.com",
        hashed_password="test-placeholder-hash",
        is_active=True
    )

    db_session.add(user)
    db_session.flush()

    return user


@pytest.fixture
def uploaded_dataset(
    db_session,
    owner,
    dataset_settings
):

    return create_dataset(
        db=db_session,
        user_id=owner.id,
        source=BytesIO(VALID_CSV),
        original_filename="employees.csv",
        settings=dataset_settings
    )


# Dataset creation tests

def test_create_dataset(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    response = uploaded_dataset

    assert response.name == "employees"
    assert response.original_filename == "employees.csv"
    assert response.row_count == 3
    assert response.column_count == 3
    assert response.file_size_bytes == len(VALID_CSV)

    assert response.column_names == [
        "name",
        "age",
        "salary"
    ]

    assert len(response.sha256_checksum) == 64

    dataset = db_session.get(
        Dataset,
        response.id
    )

    assert dataset is not None
    assert dataset.user_id == owner.id

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.is_file()
    assert file_path.read_bytes() == VALID_CSV


def test_create_dataset_hides_internal_fields(
    uploaded_dataset
):

    response = uploaded_dataset.model_dump()

    assert "storage_filename" not in response
    assert "user_id" not in response
    assert "file_path" not in response


def test_duplicate_original_filenames(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    second = create_dataset(
        db_session,
        owner.id,
        BytesIO(VALID_CSV),
        "employees.csv",
        dataset_settings
    )

    first_record = db_session.get(
        Dataset,
        uploaded_dataset.id
    )

    second_record = db_session.get(
        Dataset,
        second.id
    )

    assert uploaded_dataset.id != second.id

    assert (
        first_record.storage_filename
        != second_record.storage_filename
    )

    assert (
        uploaded_dataset.sha256_checksum
        == second.sha256_checksum
    )

    assert len(
        list(
            dataset_settings.dataset_storage_path.glob(
                "*.csv"
            )
        )
    ) == 2


# Invalid upload tests

@pytest.mark.parametrize(
    "content",
    [
        b"name,age\n",
        b"name,name\nAlice,Bob\n",
        b"name,age\nAlice\n",
        b"name,age\nAlice,25,extra\n",
        b"name,age\nAli\x00ce,25\n",
        b"name,age\n\xff,25\n"
    ]
)
def test_invalid_csv_cleanup(
    db_session,
    owner,
    dataset_settings,
    content
):

    owner_id = owner.id

    with pytest.raises(CSVValidationError):

        create_dataset(
            db_session,
            owner_id,
            BytesIO(content),
            "invalid.csv",
            dataset_settings
        )

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(Dataset)
        .where(Dataset.user_id == owner_id)
    )

    assert count == 0


def test_empty_upload(
    db_session,
    owner,
    dataset_settings
):

    with pytest.raises(DatasetStorageError):

        create_dataset(
            db_session,
            owner.id,
            BytesIO(b""),
            "empty.csv",
            dataset_settings
        )

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )


def test_invalid_extension(
    db_session,
    owner,
    dataset_settings
):

    with pytest.raises(DatasetStorageError):

        create_dataset(
            db_session,
            owner.id,
            BytesIO(VALID_CSV),
            "employees.pdf",
            dataset_settings
        )

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )


def test_oversized_upload(
    db_session,
    owner,
    dataset_settings
):

    content = b"a" * (
        dataset_settings.max_dataset_size_bytes + 1
    )

    with pytest.raises(DatasetTooLargeError):

        create_dataset(
            db_session,
            owner.id,
            BytesIO(content),
            "large.csv",
            dataset_settings
        )

    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )


# Dataset retrieval tests

def test_get_owned_dataset(
    db_session,
    owner,
    uploaded_dataset
):

    response = get_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id
    )

    assert response.id == uploaded_dataset.id
    assert response.row_count == 3


def test_get_nonexistent_dataset(
    db_session,
    owner
):

    with pytest.raises(DatasetNotFoundError):

        get_dataset(
            db_session,
            owner.id,
            uuid4()
        )


def test_get_another_users_dataset(
    db_session,
    other_user,
    uploaded_dataset
):

    with pytest.raises(DatasetNotFoundError):

        get_dataset(
            db_session,
            other_user.id,
            uploaded_dataset.id
        )


# Dataset listing tests

def test_list_owned_datasets(
    db_session,
    owner,
    other_user,
    dataset_settings,
    uploaded_dataset
):

    create_dataset(
        db_session,
        other_user.id,
        BytesIO(VALID_CSV),
        "private.csv",
        dataset_settings
    )

    response = list_datasets(
        db_session,
        owner.id
    )

    assert response.total == 1
    assert len(response.datasets) == 1

    assert (
        response.datasets[0].id
        == uploaded_dataset.id
    )


def test_list_empty_datasets(
    db_session,
    owner
):

    response = list_datasets(
        db_session,
        owner.id
    )

    assert response.total == 0
    assert response.datasets == []


def test_dataset_pagination(
    db_session,
    owner,
    dataset_settings
):

    for index in range(3):

        create_dataset(
            db_session,
            owner.id,
            BytesIO(VALID_CSV),
            f"dataset_{index}.csv",
            dataset_settings
        )

    first_page = list_datasets(
        db_session,
        owner.id,
        limit=2,
        offset=0
    )

    second_page = list_datasets(
        db_session,
        owner.id,
        limit=2,
        offset=2
    )

    assert first_page.total == 3
    assert second_page.total == 3

    assert len(first_page.datasets) == 2
    assert len(second_page.datasets) == 1

    first_ids = {
        dataset.id
        for dataset in first_page.datasets
    }

    second_ids = {
        dataset.id
        for dataset in second_page.datasets
    }

    assert first_ids.isdisjoint(second_ids)


@pytest.mark.parametrize(
    "limit,offset",
    [
        (0, 0),
        (101, 0),
        (20, -1)
    ]
)
def test_invalid_pagination(
    db_session,
    owner,
    limit,
    offset
):

    with pytest.raises(ValueError):

        list_datasets(
            db_session,
            owner.id,
            limit=limit,
            offset=offset
        )


# Dataset preview tests

def test_default_dataset_preview(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    response = preview_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings
    )

    assert response.total_rows == 3
    assert response.preview_rows == 2

    assert response.columns == [
        "name",
        "age",
        "salary"
    ]

    assert response.rows[0] == [
        "Alice",
        25,
        50000
    ]


def test_custom_dataset_preview(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    response = preview_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings,
        rows=1
    )

    assert response.preview_rows == 1


def test_preview_missing_values(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    response = preview_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings,
        rows=3
    )

    assert response.preview_rows == 3
    assert response.rows[2][2] is None


def test_preview_more_than_available_rows(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    response = preview_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings,
        rows=5
    )

    assert response.preview_rows == 3
    assert response.total_rows == 3


@pytest.mark.parametrize("rows", [0, -1, 6])
def test_invalid_preview_limit(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset,
    rows
):

    with pytest.raises(ValueError):

        preview_dataset(
            db_session,
            owner.id,
            uploaded_dataset.id,
            dataset_settings,
            rows=rows
        )


def test_preview_another_users_dataset(
    db_session,
    other_user,
    dataset_settings,
    uploaded_dataset
):

    with pytest.raises(DatasetNotFoundError):

        preview_dataset(
            db_session,
            other_user.id,
            uploaded_dataset.id,
            dataset_settings
        )


def test_preview_missing_file(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    dataset = db_session.get(
        Dataset,
        uploaded_dataset.id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    file_path.unlink()

    with pytest.raises(DatasetFileUnavailableError):

        preview_dataset(
            db_session,
            owner.id,
            uploaded_dataset.id,
            dataset_settings
        )


# Dataset deletion tests

def test_delete_owned_dataset(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    dataset = db_session.get(
        Dataset,
        uploaded_dataset.id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.exists()

    delete_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings
    )

    assert db_session.get(
        Dataset,
        uploaded_dataset.id
    ) is None

    assert not file_path.exists()


def test_delete_another_users_dataset(
    db_session,
    other_user,
    dataset_settings,
    uploaded_dataset
):

    with pytest.raises(DatasetNotFoundError):

        delete_dataset(
            db_session,
            other_user.id,
            uploaded_dataset.id,
            dataset_settings
        )

    dataset = db_session.get(
        Dataset,
        uploaded_dataset.id
    )

    assert dataset is not None

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    assert file_path.exists()


def test_delete_nonexistent_dataset(
    db_session,
    owner,
    dataset_settings
):

    with pytest.raises(DatasetNotFoundError):

        delete_dataset(
            db_session,
            owner.id,
            uuid4(),
            dataset_settings
        )


def test_delete_dataset_with_missing_file(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset
):

    dataset = db_session.get(
        Dataset,
        uploaded_dataset.id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    file_path.unlink()

    delete_dataset(
        db_session,
        owner.id,
        uploaded_dataset.id,
        dataset_settings
    )

    assert db_session.get(
        Dataset,
        uploaded_dataset.id
    ) is None

# Database and filesystem failure-handling tests

def test_upload_flush_failure_cleanup(
    db_session,
    owner,
    dataset_settings,
    monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError

    owner_id = owner.id

    def fail_flush(*args, **kwargs):
        raise SQLAlchemyError(
            "Simulated database flush failure"
        )

    with monkeypatch.context() as patch:

        patch.setattr(
            db_session,
            "flush",
            fail_flush
        )

        with pytest.raises(SQLAlchemyError):

            create_dataset(
                db_session,
                owner_id,
                BytesIO(VALID_CSV),
                "failure.csv",
                dataset_settings
            )

    # No uploaded file should remain.
    assert not list(
        dataset_settings.dataset_storage_path.iterdir()
    )

    count = db_session.scalar(
        select(func.count())
        .select_from(Dataset)
        .where(Dataset.user_id == owner_id)
    )

    assert count == 0


def test_upload_commit_failure_preserves_file(
    db_session,
    owner,
    dataset_settings,
    monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError

    owner_id = owner.id

    def fail_commit():
        raise SQLAlchemyError(
            "Simulated database commit failure"
        )

    with monkeypatch.context() as patch:

        patch.setattr(
            db_session,
            "commit",
            fail_commit
        )

        with pytest.raises(SQLAlchemyError):

            create_dataset(
                db_session,
                owner_id,
                BytesIO(VALID_CSV),
                "failure.csv",
                dataset_settings
            )

    # Preserve the file when commit outcome is uncertain.
    files = list(
        dataset_settings.dataset_storage_path.glob("*.csv")
    )

    assert len(files) == 1
    assert files[0].read_bytes() == VALID_CSV

    count = db_session.scalar(
        select(func.count())
        .select_from(Dataset)
        .where(Dataset.user_id == owner_id)
    )

    assert count == 0


def test_delete_commit_failure_preserves_dataset(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset,
    monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError

    dataset_id = uploaded_dataset.id
    owner_id = owner.id

    dataset = db_session.get(
        Dataset,
        dataset_id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    def fail_commit():
        raise SQLAlchemyError(
            "Simulated deletion commit failure"
        )

    with monkeypatch.context() as patch:

        patch.setattr(
            db_session,
            "commit",
            fail_commit
        )

        with pytest.raises(SQLAlchemyError):

            delete_dataset(
                db_session,
                owner_id,
                dataset_id,
                dataset_settings
            )

    assert db_session.get(
        Dataset,
        dataset_id
    ) is not None

    assert file_path.exists()
    assert file_path.read_bytes() == VALID_CSV


def test_delete_file_cleanup_failure(
    db_session,
    owner,
    dataset_settings,
    uploaded_dataset,
    monkeypatch,
    caplog
):
    from app.services import dataset as dataset_service

    dataset_id = uploaded_dataset.id

    dataset = db_session.get(
        Dataset,
        dataset_id
    )

    file_path = (
        dataset_settings.dataset_storage_path
        / dataset.storage_filename
    )

    def fail_file_cleanup(*args, **kwargs):
        raise OSError(
            "Simulated filesystem deletion failure"
        )

    with monkeypatch.context() as patch:

        patch.setattr(
            dataset_service,
            "delete_dataset_file",
            fail_file_cleanup
        )

        delete_dataset(
            db_session,
            owner.id,
            dataset_id,
            dataset_settings
        )

    # Database deletion has already succeeded.
    assert db_session.get(
        Dataset,
        dataset_id
    ) is None

    # Failed file cleanup leaves an orphan for reconciliation.
    assert file_path.exists()

    assert "Dataset file cleanup failed." in caplog.text