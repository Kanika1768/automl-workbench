
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class RegisteredModel(Base):
    """Persistent metadata for a serialized fitted ML pipeline."""

    __tablename__ = "registered_models"

    __table_args__ = (
        # Ensure the training run belongs to the same experiment.
        ForeignKeyConstraint(
            ["training_run_id", "experiment_id"],
            ["training_runs.id", "training_runs.experiment_id"],
            name="fk_registered_models_training_run_experiment",
            ondelete="RESTRICT",
        ),

        # Each training run can register at most one model.
        UniqueConstraint(
            "training_run_id",
            name="uq_registered_models_training_run_id",
        ),

        # Model versions must be unique within an experiment.
        UniqueConstraint(
            "experiment_id",
            "version",
            name="uq_registered_models_experiment_version",
        ),

        # Each artifact must have a unique storage filename.
        UniqueConstraint(
            "artifact_filename",
            name="uq_registered_models_artifact_filename",
        ),

        # Model versions start at one.
        CheckConstraint(
            "version >= 1",
            name="ck_registered_models_positive_version",
        ),

        # Restrict filenames to internally generated UUIDs.
        CheckConstraint(
            "artifact_filename ~ '^[0-9a-f]{32}[.]joblib$'",
            name="ck_registered_models_valid_filename",
        ),

        # Serialized artifacts cannot be empty.
        CheckConstraint(
            "artifact_size_bytes > 0",
            name="ck_registered_models_positive_artifact_size",
        ),

        # Validate the SHA-256 artifact checksum.
        CheckConstraint(
            "artifact_checksum ~ '^[0-9a-f]{64}$'",
            name="ck_registered_models_valid_checksum",
        ),

        # Classification labels must be stored as an array.
        CheckConstraint(
            "jsonb_typeof(class_labels) = 'array'",
            name="ck_registered_models_class_labels_array",
        ),

        # Supported classification tasks contain 2–100 classes.
        CheckConstraint(
            """
            CASE
                WHEN jsonb_typeof(class_labels) = 'array'
                THEN jsonb_array_length(class_labels)
                     BETWEEN 2 AND 100
                ELSE FALSE
            END
            """,
            name="ck_registered_models_valid_class_count",
        ),

        # Only internally generated Joblib artifacts are supported.
        CheckConstraint(
            "serialization_format = 'joblib'",
            name="ck_registered_models_serialization_format",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    training_run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        nullable=False,
    )

    experiment_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        nullable=False,
    )

    version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    artifact_filename: Mapped[str] = mapped_column(
        String(39),
        nullable=False,
    )

    artifact_size_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )

    artifact_checksum: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )

    class_labels: Mapped[list] = mapped_column(
        JSONB,
        nullable=False,
    )

    serialization_format: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="joblib",
        server_default=text("'joblib'"),
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
