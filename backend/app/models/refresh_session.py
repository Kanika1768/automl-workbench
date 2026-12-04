import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Uuid,
    func,
    text
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class RefreshSession(Base):
    __tablename__ = "refresh_sessions"

    __table_args__ = (
        CheckConstraint(
            "expires_at > created_at",
            name="ck_refresh_sessions_valid_expiry"
        ),
        CheckConstraint(
            "char_length(token_hash) = 64",
            name="ck_refresh_sessions_hash_length"
        ),
        Index(
            "ix_refresh_sessions_user_id",
            "user_id"
        ),
        Index(
            "ix_refresh_sessions_family_id",
            "family_id"
        ),
        Index(
            "ix_refresh_sessions_expires_at",
            "expires_at"
        ),
        Index(
            "uq_refresh_sessions_active_family",
            "family_id",
            unique=True,
            postgresql_where=text(
                "used_at IS NULL AND revoked_at IS NULL"
            )
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey(
            "users.id",
            ondelete="CASCADE"
        ),
        nullable=False
    )

    family_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        nullable=False
    )

    token_hash: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False
    )

    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )