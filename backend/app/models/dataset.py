import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Uuid,
    func
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Dataset(Base):
    __tablename__ = "datasets"

    __table_args__ = (
        CheckConstraint(
            "file_size_bytes > 0",
            name="ck_datasets_positive_file_size"
        ),
        CheckConstraint(
            "row_count > 0",
            name="ck_datasets_positive_row_count"
        ),
        CheckConstraint(
            "column_count > 0",
            name="ck_datasets_positive_column_count"
        ),
        CheckConstraint(
            "sha256_checksum ~ '^[0-9a-f]{64}$'",
            name="ck_datasets_valid_checksum"
        ),
        CheckConstraint(
            "jsonb_typeof(column_names) = 'array'",
            name="ck_datasets_column_names_array"
        ),
        CheckConstraint(
            "jsonb_typeof(column_types) = 'object'",
            name="ck_datasets_column_types_object"
        ),
        Index(
            "ix_datasets_user_id_created_at",
            "user_id",
            "created_at"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False
    )

    name: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    original_filename: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    storage_filename: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False
    )

    file_size_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False
    )

    row_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    column_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    column_names: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False
    )

    column_types: Mapped[dict[str, str]] = mapped_column(
        JSONB,
        nullable=False
    )

    sha256_checksum: Mapped[str] = mapped_column(
        String(64),
        nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now()
    )