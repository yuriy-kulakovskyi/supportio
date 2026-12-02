"""caller profiles

Revision ID: c86a3f52b761
Revises: 9fca18ad5132
Create Date: 2026-12-02 18:30:00.000000

What an agent knows about one caller across calls -- for now their name.
Call summaries leave names out, and similarity search over summaries cannot
be relied on to surface a fact like that, so it is kept as a fact.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c86a3f52b761"
down_revision: str | None = "9fca18ad5132"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "caller_profiles",
        sa.Column("agent_id", sa.UUID(), nullable=False),
        sa.Column("caller_number", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_caller_profiles_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_caller_profiles")),
        sa.UniqueConstraint(
            "agent_id",
            "caller_number",
            name=op.f("uq_caller_profiles_agent_id"),
        ),
    )


def downgrade() -> None:
    op.drop_table("caller_profiles")
