"""Durable one-shot activations and notification history."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "alert_activations",
        sa.Column("rule_id", sa.Text(), primary_key=True),
        sa.Column("activation_id", sa.Text(), primary_key=True),
        sa.Column("rule_json", sa.Text(), nullable=False),
        sa.Column("event_id", sa.Text(), nullable=True),
    )
    op.create_table(
        "alert_events",
        sa.Column("sequence", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("event_id", sa.Text(), nullable=False, unique=True),
        sa.Column("rule_id", sa.Text(), nullable=False),
        sa.Column("activation_id", sa.Text(), nullable=False),
        sa.Column("event_json", sa.Text(), nullable=False),
        sa.Column("read", sa.Boolean(), nullable=False),
        sa.UniqueConstraint("rule_id", "activation_id"),
    )


def downgrade() -> None:
    op.drop_table("alert_events")
    op.drop_table("alert_activations")
