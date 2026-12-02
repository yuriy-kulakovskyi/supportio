"""agent sync fields: external_id and source_updated_at

Revision ID: 30aff769726b
Revises: a7c3e9d41b20
Create Date: 2026-12-02 10:00:00.000000

Agents are about to be owned by the business service. `external_id` is that
service's id for the agent and is never generated here; `source_updated_at`
is the `updated_at` of the last change applied from it, so a message that
arrives late can be recognised as stale and dropped.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "30aff769726b"
down_revision: str | None = "a7c3e9d41b20"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "agents", sa.Column("external_id", sa.String(length=64), nullable=True)
    )
    op.add_column(
        "agents",
        sa.Column("source_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_unique_constraint(
        op.f("uq_agents_external_id"), "agents", ["external_id"]
    )


def downgrade() -> None:
    op.drop_constraint(op.f("uq_agents_external_id"), "agents", type_="unique")
    op.drop_column("agents", "source_updated_at")
    op.drop_column("agents", "external_id")
