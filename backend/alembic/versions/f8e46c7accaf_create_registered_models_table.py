
"""create registered models table

Revision ID: f8e46c7accaf
Revises: 3f7abb9b3375
Create Date: 2026-12-18 19:20:15.135277

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# Revision identifiers, used by Alembic.
revision: str = "f8e46c7accaf"
down_revision: Union[str, Sequence[str], None] = "3f7abb9b3375"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""

    # Create the referenced unique constraint first.
    op.create_unique_constraint(
        "uq_training_runs_id_experiment_id",
        "training_runs",
        ["id", "experiment_id"],
    )

    # Create the model registry table.
    op.create_table(
        "registered_models",

        sa.Column(
            "id",
            sa.Uuid(),
            nullable=False,
        ),

        sa.Column(
            "training_run_id",
            sa.Uuid(),
            nullable=False,
        ),

        sa.Column(
            "experiment_id",
            sa.Uuid(),
            nullable=False,
        ),

        sa.Column(
            "version",
            sa.Integer(),
            nullable=False,
        ),

        sa.Column(
            "artifact_filename",
            sa.String(length=39),
            nullable=False,
        ),

        sa.Column(
            "artifact_size_bytes",
            sa.BigInteger(),
            nullable=False,
        ),

        sa.Column(
            "artifact_checksum",
            sa.String(length=64),
            nullable=False,
        ),

        sa.Column(
            "class_labels",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),

        sa.Column(
            "serialization_format",
            sa.String(length=20),
            server_default=sa.text("'joblib'"),
            nullable=False,
        ),

        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),

        # Validate the number of classification labels.
        sa.CheckConstraint(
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

        # Validate the artifact checksum.
        sa.CheckConstraint(
            "artifact_checksum ~ '^[0-9a-f]{64}$'",
            name="ck_registered_models_valid_checksum",
        ),

        # Validate the internal artifact filename.
        sa.CheckConstraint(
            "artifact_filename ~ '^[0-9a-f]{32}[.]joblib$'",
            name="ck_registered_models_valid_filename",
        ),

        # Require an array of class labels.
        sa.CheckConstraint(
            "jsonb_typeof(class_labels) = 'array'",
            name="ck_registered_models_class_labels_array",
        ),

        # Restrict serialization format.
        sa.CheckConstraint(
            "serialization_format = 'joblib'",
            name="ck_registered_models_serialization_format",
        ),

        # Require a nonempty artifact.
        sa.CheckConstraint(
            "artifact_size_bytes > 0",
            name="ck_registered_models_positive_artifact_size",
        ),

        # Require positive model versions.
        sa.CheckConstraint(
            "version >= 1",
            name="ck_registered_models_positive_version",
        ),

        # Enforce experiment-consistent registration.
        sa.ForeignKeyConstraint(
            ["training_run_id", "experiment_id"],
            ["training_runs.id", "training_runs.experiment_id"],
            name="fk_registered_models_training_run_experiment",
            ondelete="RESTRICT",
        ),

        sa.PrimaryKeyConstraint("id"),

        sa.UniqueConstraint(
            "artifact_filename",
            name="uq_registered_models_artifact_filename",
        ),

        sa.UniqueConstraint(
            "experiment_id",
            "version",
            name="uq_registered_models_experiment_version",
        ),

        sa.UniqueConstraint(
            "training_run_id",
            name="uq_registered_models_training_run_id",
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""

    # Remove the dependent table first.
    op.drop_table("registered_models")

    # Remove the referenced unique constraint afterward.
    op.drop_constraint(
        "uq_training_runs_id_experiment_id",
        "training_runs",
        type_="unique",
    )
