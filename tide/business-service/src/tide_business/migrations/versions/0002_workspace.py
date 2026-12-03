"""Persist the versioned local workspace without credentials or market data."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "preferences_workspace",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.Text(), nullable=True),
        sa.Column("migration_source", sa.Text(), nullable=True),
        sa.CheckConstraint("id = 1", name="single_workspace"),
        sa.CheckConstraint("revision >= 0", name="positive_revision"),
    )
    op.execute(
        sa.text("INSERT INTO preferences_workspace (id, revision) VALUES (1, 0)")
    )


def downgrade() -> None:
    op.drop_table("preferences_workspace")
