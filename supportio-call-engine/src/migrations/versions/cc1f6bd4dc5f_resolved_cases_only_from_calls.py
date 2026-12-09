"""resolved cases only from calls

Revision ID: cc1f6bd4dc5f
Revises: 9f3b6d1e2a47
Create Date: 2026-12-09 15:00:00.000000

Businesses never write resolved cases: they come from calls, and the
business only deletes them. So every case has the agent that learned it,
and `source` -- which told business-entered cases apart -- goes.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "cc1f6bd4dc5f"
down_revision: str | None = "9f3b6d1e2a47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # None were ever written in use; any left would break NOT NULL below.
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
    op.drop_column("bottlenecks", "source")
    op.alter_column("bottlenecks", "agent_id", nullable=False)


def downgrade() -> None:
    op.alter_column("bottlenecks", "agent_id", nullable=True)
    op.add_column(
        "bottlenecks",
        sa.Column(
            "source", sa.String(length=16), server_default="call", nullable=False
        ),
    )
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
