from io import BytesIO
from uuid import uuid4

import pytest

from app.config import Settings
from app.models.user import User

from app.schemas.analysis import (
    DatasetAnalysisResponse,
    TargetAnalysisResponse,
)

from app.services.analysis import (
    get_dataset_analysis,
    get_target_analysis,
    InvalidAnalysisParameterError,
    InvalidTargetColumnError,
)

from app.services.dataset import (
    create_dataset,
    get_owned_dataset,
    DatasetNotFoundError,
    DatasetFileUnavailableError,
)

from app.utils.dataset_storage import (
    get_dataset_file_path,
)

pytestmark = pytest.mark.integration


VALID_CSV = (
    b"age,salary,department,country,churn\n"
    b"20,30000,IT,India,No\n"
    b"25,40000,HR,India,No\n"
    b"30,50000,IT,India,No\n"
    b"35,60000,Finance,India,No\n"
    b"40,70000,IT,India,No\n"
    b"45,,HR,India,No\n"
    b"50,90000,IT,India,No\n"
    b"55,100000,Finance,India,No\n"
    b"60,110000,IT,India,Yes\n"
    b"65,120000,HR,India,Yes\n"
)


@pytest.fixture
def analysis_settings(tmp_path):
    return Settings(
        dataset_storage_dir=tmp_path / "datasets",
        max_dataset_size_mb=1,
        max_dataset_rows=100,
        max_dataset_columns=10,
        default_preview_rows=2,
        max_preview_rows=5,
        _env_file=None,
    )


@pytest.fixture
def owner(db_session):
    user = User(
        full_name="Analysis Owner",
        email=f"owner-{uuid4().hex}@example.com",
        hashed_password="test-placeholder-hash",
    )

    db_session.add(user)
    db_session.flush()

    return user


@pytest.fixture
def other_user(db_session):
    user = User(
        full_name="Other User",
        email=f"other-{uuid4().hex}@example.com",
        hashed_password="test-placeholder-hash",
    )

    db_session.add(user)
    db_session.flush()

    return user


@pytest.fixture
def uploaded_dataset(
    db_session,
    owner,
    analysis_settings,
):
    return create_dataset(
        db=db_session,
        user_id=owner.id,
        source=BytesIO(VALID_CSV),
        original_filename="customer_churn.csv",
        settings=analysis_settings,
    )


def test_get_dataset_analysis(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_dataset_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
    )

    assert isinstance(response, DatasetAnalysisResponse)

    assert response.dataset_id == uploaded_dataset.id
    assert response.analyzed_at.utcoffset() is not None

    assert response.overview.row_count == 10
    assert response.overview.column_count == 5
    assert response.overview.total_cells == 50

    assert response.overview.numerical_columns == 2
    assert response.overview.categorical_columns == 3
    assert response.overview.boolean_columns == 0

    assert response.overview.missing_values == 1
    assert response.overview.missing_percentage == 2.0
    assert response.overview.duplicate_rows == 0

    assert len(response.columns) == 5
    assert len(response.numerical_statistics) == 2
    assert len(response.numerical_distributions) == 2
    assert len(response.categorical_statistics) == 3

    assert response.correlations.columns == [
        "age",
        "salary",
    ]


def test_analysis_custom_histogram_bins(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_dataset_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
        bins=5,
    )

    for distribution in response.numerical_distributions:
        assert len(distribution.bins) == 5

        assert sum(item.count for item in distribution.bins) == distribution.valid_count


def test_analysis_custom_category_limit(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_dataset_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
        top_n=2,
    )

    department = next(
        item for item in response.categorical_statistics if item.column == "department"
    )

    assert len(department.categories) == 2
    assert department.unique_count == 3
    assert department.is_truncated is True
    assert department.other_count == 2


def test_analysis_data_quality_findings(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_dataset_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
    )

    findings = {(issue.code, issue.column) for issue in response.data_quality.issues}

    assert ("SMALL_DATASET", None) in findings
    assert ("MISSING_VALUES", "salary") in findings
    assert ("CONSTANT_COLUMN", "country") in findings


def test_get_target_analysis(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_target_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
        target_column="churn",
    )

    assert isinstance(response, TargetAnalysisResponse)

    assert response.dataset_id == uploaded_dataset.id
    assert response.analyzed_at.utcoffset() is not None
    assert response.target_column == "churn"

    assert response.total_rows == 10
    assert response.valid_count == 10
    assert response.missing_count == 0

    assert response.class_count == 2
    assert response.majority_class_count == 8
    assert response.minority_class_count == 2

    assert response.imbalance_ratio == 4.0
    assert response.is_imbalanced is True

    assert response.majority_baseline_accuracy == 80.0
    assert response.is_classification_candidate is True

    assert response.warnings
    assert response.blockers == []


def test_unsuitable_target_returns_blockers(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    response = get_target_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
        settings=analysis_settings,
        target_column="country",
    )

    assert response.class_count == 1
    assert response.is_classification_candidate is False
    assert response.blockers


def test_nonexistent_target_rejected(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    with pytest.raises(
        InvalidTargetColumnError,
        match="Target column does not exist.",
    ):
        get_target_analysis(
            db=db_session,
            user_id=owner.id,
            dataset_id=uploaded_dataset.id,
            settings=analysis_settings,
            target_column="nonexistent_column",
        )


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_analysis_rejects_foreign_dataset(
    db_session,
    other_user,
    uploaded_dataset,
    analysis_settings,
    operation,
    monkeypatch,
):
    def forbidden_loader(*args, **kwargs):
        pytest.fail("Dataset file must not be loaded before ownership verification.")

    monkeypatch.setattr(
        "app.services.analysis.load_dataset_dataframe",
        forbidden_loader,
    )

    with pytest.raises(DatasetNotFoundError):
        if operation == "dataset":
            get_dataset_analysis(
                db=db_session,
                user_id=other_user.id,
                dataset_id=uploaded_dataset.id,
                settings=analysis_settings,
            )

        else:
            get_target_analysis(
                db=db_session,
                user_id=other_user.id,
                dataset_id=uploaded_dataset.id,
                settings=analysis_settings,
                target_column="churn",
            )


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_analysis_rejects_missing_dataset(
    db_session,
    owner,
    analysis_settings,
    operation,
):
    missing_id = uuid4()

    with pytest.raises(DatasetNotFoundError):
        if operation == "dataset":
            get_dataset_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=missing_id,
                settings=analysis_settings,
            )

        else:
            get_target_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=missing_id,
                settings=analysis_settings,
                target_column="churn",
            )


@pytest.mark.parametrize(
    "bins",
    [-1, 0, 51, 100],
)
def test_invalid_histogram_bins_rejected(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
    bins,
):
    with pytest.raises(InvalidAnalysisParameterError):
        get_dataset_analysis(
            db=db_session,
            user_id=owner.id,
            dataset_id=uploaded_dataset.id,
            settings=analysis_settings,
            bins=bins,
        )


@pytest.mark.parametrize(
    "top_n",
    [-1, 0, 51, 100],
)
def test_invalid_category_limit_rejected(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
    top_n,
):
    with pytest.raises(InvalidAnalysisParameterError):
        get_dataset_analysis(
            db=db_session,
            user_id=owner.id,
            dataset_id=uploaded_dataset.id,
            settings=analysis_settings,
            top_n=top_n,
        )


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_analysis_missing_file(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
    operation,
):
    dataset = get_owned_dataset(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
    )

    file_path = get_dataset_file_path(
        dataset.storage_filename,
        analysis_settings,
    )

    file_path.unlink()

    with pytest.raises(DatasetFileUnavailableError):
        if operation == "dataset":
            get_dataset_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=dataset.id,
                settings=analysis_settings,
            )

        else:
            get_target_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=dataset.id,
                settings=analysis_settings,
                target_column="churn",
            )


@pytest.mark.parametrize(
    "operation",
    ["dataset", "target"],
)
def test_analysis_corrupted_file(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
    operation,
):
    dataset = get_owned_dataset(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
    )

    file_path = get_dataset_file_path(
        dataset.storage_filename,
        analysis_settings,
    )

    original_content = file_path.read_bytes()

    modified_content = original_content.replace(
        b"30000",
        b"99999",
        1,
    )

    assert modified_content != original_content
    assert len(modified_content) == len(original_content)

    file_path.write_bytes(modified_content)

    with pytest.raises(DatasetFileUnavailableError):
        if operation == "dataset":
            get_dataset_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=dataset.id,
                settings=analysis_settings,
            )

        else:
            get_target_analysis(
                db=db_session,
                user_id=owner.id,
                dataset_id=dataset.id,
                settings=analysis_settings,
                target_column="churn",
            )


def test_analysis_preserves_original_dataset(
    db_session,
    owner,
    uploaded_dataset,
    analysis_settings,
):
    dataset = get_owned_dataset(
        db=db_session,
        user_id=owner.id,
        dataset_id=uploaded_dataset.id,
    )

    file_path = get_dataset_file_path(
        dataset.storage_filename,
        analysis_settings,
    )

    original_content = file_path.read_bytes()
    original_checksum = dataset.sha256_checksum
    original_updated_at = dataset.updated_at

    get_dataset_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=dataset.id,
        settings=analysis_settings,
    )

    get_target_analysis(
        db=db_session,
        user_id=owner.id,
        dataset_id=dataset.id,
        settings=analysis_settings,
        target_column="churn",
    )

    db_session.refresh(dataset)

    assert file_path.read_bytes() == original_content
    assert dataset.sha256_checksum == original_checksum
    assert dataset.updated_at == original_updated_at
