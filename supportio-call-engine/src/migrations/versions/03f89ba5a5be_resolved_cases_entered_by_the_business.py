"""resolved cases entered by the business

Revision ID: 03f89ba5a5be
Revises: ac196a746e09
Create Date: 2026-12-02 10:20:00.000000

A business can now hand over resolved cases of its own. They live next to
the call-learned ones, told apart by `source`, so replacing one kind never
touches the other. A business-entered case belongs to no agent.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "03f89ba5a5be"
down_revision: str | None = "ac196a746e09"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "bottlenecks",
        sa.Column(
            "source", sa.String(length=16), server_default="call", nullable=False
        ),
    )
    op.alter_column("bottlenecks", "agent_id", nullable=True)
    op.create_check_constraint(
        "source_known", "bottlenecks", "source IN ('call', 'business')"
    )
    op.create_check_constraint(
        "business_source_has_business",
        "bottlenecks",
        "source <> 'business' OR business_id IS NOT NULL",
    )
    op.create_check_constraint(
        "call_source_has_agent",
        "bottlenecks",
        "source <> 'call' OR agent_id IS NOT NULL",
    )


def downgrade() -> None:
    # The old schema has neither a source nor agent-less rows: the business's
    # own cases have nowhere to go and are dropped.
    op.execute("DELETE FROM bottlenecks WHERE source = 'business'")
    op.drop_constraint(
        op.f("ck_bottlenecks_call_source_has_agent"), "bottlenecks", type_="check"
    )
    op.drop_constraint(
        op.f("ck_bottlenecks_business_source_has_business"),
        "bottlenecks",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_bottlenecks_source_known"), "bottlenecks", type_="check"
    )
    op.alter_column("bottlenecks", "agent_id", nullable=False)
    op.drop_column("bottlenecks", "source")
