
import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
    Uuid,
    func,
    text,
    UniqueConstraint,
)

from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class TrainingRun(Base):
    """Persistent record of an individual training execution."""

    __tablename__ = "training_runs"

    __table_args__ = (
                # Support experiment-consistent model registration.
        UniqueConstraint(
            "id",
            "experiment_id",
            name="uq_training_runs_id_experiment_id",
        ),
        # Supported lifecycle states.
        CheckConstraint(
            "status IN "
            "('pending', 'running', 'succeeded', 'failed')",
            name="ck_training_runs_valid_status",
        ),

        # Dataset integrity.
        CheckConstraint(
            "dataset_checksum ~ '^[0-9a-f]{64}$'",
            name="ck_training_runs_valid_checksum",
        ),

        # Structured metadata.
        CheckConstraint(
            "jsonb_typeof(configuration_snapshot) = 'object'",
            name="ck_training_runs_configuration_object",
        ),
        CheckConstraint(
            "jsonb_typeof(environment_metadata) = 'object'",
            name="ck_training_runs_environment_object",
        ),
        CheckConstraint(
            "selection_result IS NULL OR "
            "jsonb_typeof(selection_result) = 'object'",
            name="ck_training_runs_selection_object",
        ),
        CheckConstraint(
            "evaluation_result IS NULL OR "
            "jsonb_typeof(evaluation_result) = 'object'",
            name="ck_training_runs_evaluation_object",
        ),
        CheckConstraint(
            "training_metadata IS NULL OR "
            "jsonb_typeof(training_metadata) = 'object'",
            name="ck_training_runs_metadata_object",
        ),

        # Supported winning algorithms.
        CheckConstraint(
            "best_model_name IS NULL OR "
            "best_model_name IN ("
            "'logistic_regression', "
            "'knn', "
            "'decision_tree', "
            "'random_forest', "
            "'svm'"
            ")",
            name="ck_training_runs_valid_best_model",
        ),

        # Valid classification score.
        CheckConstraint(
            "best_cv_score IS NULL OR "
            "(best_cv_score >= 0 AND best_cv_score <= 1)",
            name="ck_training_runs_valid_cv_score",
        ),

        # Timestamp consistency.
        CheckConstraint(
            "started_at IS NULL OR started_at >= created_at",
            name="ck_training_runs_valid_started_at",
        ),
        CheckConstraint(
            "completed_at IS NULL OR "
            "completed_at >= created_at",
            name="ck_training_runs_valid_completed_at",
        ),
        CheckConstraint(
            "started_at IS NULL OR completed_at IS NULL OR "
            "completed_at >= started_at",
            name="ck_training_runs_timestamp_order",
        ),

        # Pending and running states.
        CheckConstraint(
            "status != 'pending' OR "
            "(started_at IS NULL AND completed_at IS NULL)",
            name="ck_training_runs_pending_timestamps",
        ),
        CheckConstraint(
            "status != 'running' OR "
            "(started_at IS NOT NULL AND completed_at IS NULL)",
            name="ck_training_runs_running_timestamps",
        ),

        # Successful runs require complete results.
        CheckConstraint(
            "status != 'succeeded' OR ("
            "started_at IS NOT NULL AND "
            "completed_at IS NOT NULL AND "
            "best_model_name IS NOT NULL AND "
            "best_cv_score IS NOT NULL AND "
            "selection_result IS NOT NULL AND "
            "evaluation_result IS NOT NULL AND "
            "training_metadata IS NOT NULL"
            ")",
            name="ck_training_runs_successful_results",
        ),

        # Only successful runs expose final model results.
        CheckConstraint(
            "status = 'succeeded' OR ("
            "best_model_name IS NULL AND "
            "best_cv_score IS NULL AND "
            "evaluation_result IS NULL AND "
            "training_metadata IS NULL"
            ")",
            name="ck_training_runs_final_results_status",
        ),

        # Failed runs require sanitized failure details.
        CheckConstraint(
            "status != 'failed' OR ("
            "completed_at IS NOT NULL AND "
            "error_message IS NOT NULL AND "
            "length(btrim(error_message)) > 0"
            ")",
            name="ck_training_runs_failed_details",
        ),
        CheckConstraint(
            "status = 'failed' OR error_message IS NULL",
            name="ck_training_runs_error_status",
        ),
        CheckConstraint(
            "error_message IS NULL OR "
            "length(error_message) <= 1000",
            name="ck_training_runs_error_length",
        ),

        # Efficient experiment history queries.
        Index(
            "ix_training_runs_experiment_id_created_at",
            "experiment_id",
            "created_at",
        ),
        Index(
            "ix_training_runs_status",
            "status",
        ),

        # Prevent concurrent active runs for one experiment.
        Index(
            "uq_training_runs_active_experiment",
            "experiment_id",
            unique=True,
            postgresql_where=text(
                "status IN ('pending', 'running')"
            ),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    experiment_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey(
            "experiments.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="pending",
        server_default=text("'pending'"),
    )

    configuration_snapshot: Mapped[dict] = mapped_column(
        JSONB,
        nullable=False,
    )

    dataset_checksum: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )

    environment_metadata: Mapped[dict] = mapped_column(
        JSONB,
        nullable=False,
    )

    best_model_name: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    best_cv_score: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    selection_result: Mapped[dict | None] = mapped_column(
        JSONB(none_as_null=True),
        nullable=True,
    )

    evaluation_result: Mapped[dict | None] = mapped_column(
        JSONB(none_as_null=True),
        nullable=True,
    )

    training_metadata: Mapped[dict | None] = mapped_column(
        JSONB(none_as_null=True),
        nullable=True,
    )

    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
