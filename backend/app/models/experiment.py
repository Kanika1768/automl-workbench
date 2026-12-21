
import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    func,
    text,
)

from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Experiment(Base):
    """Persistent configuration for an AutoML experiment."""

    __tablename__ = "experiments"

    __table_args__ = (
        CheckConstraint(
            "length(btrim(name)) > 0",
            name="ck_experiments_nonempty_name",
        ),
        CheckConstraint(
            "description IS NULL OR length(description) <= 2000",
            name="ck_experiments_description_length",
        ),
        CheckConstraint(
            "jsonb_typeof(configuration) = 'object'",
            name="ck_experiments_configuration_object",
        ),
        CheckConstraint(
            "last_model_version >= 0",
            name="ck_experiments_nonnegative_model_version",
        ),
        Index(
            "ix_experiments_dataset_id_created_at",
            "dataset_id",
            "created_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    dataset_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey(
            "datasets.id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )

    name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    configuration: Mapped[dict] = mapped_column(
        JSONB,
        nullable=False,
    )
    last_model_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
