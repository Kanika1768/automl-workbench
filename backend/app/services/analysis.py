from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.config import Settings

from app.ml_engine.eda import (
    analyze_dataset,
    analyze_target,
)

from app.schemas.analysis import (
    DatasetAnalysisResponse,
    TargetAnalysisResponse,
)

from app.services.dataset import (
    get_owned_dataset,
    DatasetFileUnavailableError,
)

from app.utils.dataset_loader import (
    load_dataset_dataframe,
    DatasetLoadError,
)


class InvalidAnalysisParameterError(ValueError):
    """Raised when an analysis parameter is invalid."""


class InvalidTargetColumnError(ValueError):
    """Raised when the selected target column does not exist."""


def get_dataset_analysis(
    db: Session,
    user_id: UUID,
    dataset_id: UUID,
    settings: Settings,
    *,
    bins: int = 10,
    top_n: int = 10,
) -> DatasetAnalysisResponse:
    """Generate an EDA report for a dataset owned by the user."""

    if not 1 <= bins <= 50:
        raise InvalidAnalysisParameterError("Histogram bins must be between 1 and 50.")

    if not 1 <= top_n <= 50:
        raise InvalidAnalysisParameterError(
            "Top category count must be between 1 and 50."
        )

    dataset = get_owned_dataset(
        db=db,
        user_id=user_id,
        dataset_id=dataset_id,
    )

    try:
        dataframe = load_dataset_dataframe(
            dataset=dataset,
            settings=settings,
        )

    except DatasetLoadError as exc:
        raise DatasetFileUnavailableError("Dataset file is unavailable.") from exc

    report = analyze_dataset(
        dataframe,
        bins=bins,
        top_n=top_n,
    )

    return DatasetAnalysisResponse.model_validate(
        {
            "dataset_id": dataset.id,
            "analyzed_at": datetime.now(timezone.utc),
            **report,
        }
    )


def get_target_analysis(
    db: Session,
    user_id: UUID,
    dataset_id: UUID,
    settings: Settings,
    *,
    target_column: str,
) -> TargetAnalysisResponse:
    """Analyze a selected classification target."""

    dataset = get_owned_dataset(
        db=db,
        user_id=user_id,
        dataset_id=dataset_id,
    )

    if target_column not in dataset.column_names:
        raise InvalidTargetColumnError("Target column does not exist.")

    try:
        dataframe = load_dataset_dataframe(
            dataset=dataset,
            settings=settings,
        )

    except DatasetLoadError as exc:
        raise DatasetFileUnavailableError("Dataset file is unavailable.") from exc

    report = analyze_target(
        dataframe,
        target_column=target_column,
    )

    return TargetAnalysisResponse.model_validate(
        {
            "dataset_id": dataset.id,
            "analyzed_at": datetime.now(timezone.utc),
            **report,
        }
    )
