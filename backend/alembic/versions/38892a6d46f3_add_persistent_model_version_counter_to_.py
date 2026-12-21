
"""add persistent model version counter to experiments

Revision ID: 38892a6d46f3
Revises: f8e46c7accaf
Create Date: 2026-12-21 12:50:49.785443

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# Revision identifiers, used by Alembic.

revision: str = "38892a6d46f3"

down_revision: Union[str, Sequence[str], None] = (
    "f8e46c7accaf"
)

branch_labels: Union[str, Sequence[str], None] = None

depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add and initialize the persistent model version counter."""

    # 1. Add the version counter.

    op.add_column(
        "experiments",
        sa.Column(
            "last_model_version",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )

    # 2. Initialize counters from existing registered models.
    # Experiments without registered models retain version 0.

    op.execute(
        sa.text(
            """
            UPDATE experiments AS e
            SET last_model_version = COALESCE(
                (
                    SELECT MAX(rm.version)
                    FROM registered_models AS rm
                    WHERE rm.experiment_id = e.id
                ),
                0
            )
            """
        )
    )

    # 3. Prevent negative version counters.

    op.create_check_constraint(
        "ck_experiments_nonnegative_model_version",
        "experiments",
        "last_model_version >= 0",
    )


def downgrade() -> None:
    """Remove the persistent model version counter."""

    # Remove the constraint before dropping its column.

    op.drop_constraint(
        "ck_experiments_nonnegative_model_version",
        "experiments",
        type_="check",
    )

    op.drop_column(
        "experiments",
        "last_model_version",
    )
