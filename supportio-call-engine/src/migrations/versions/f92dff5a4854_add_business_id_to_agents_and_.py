"""add business_id to agents and bottlenecks

Revision ID: f92dff5a4854
Revises: 5b5956228d48
Create Date: 2026-11-27 23:50:00.000000

A resolved case is shared across the agents of ONE business. Businesses are
owned by another service with another database, so this is an opaque external
id: no ForeignKey, no join, and nothing here validates that the business
exists. Canonical form is enforced by a CHECK instead, because the read path
compares the value in SQL.

Existing `bottlenecks` rows end up with `business_id = NULL` and stay
reachable through the agent-only fallback in the query scope, which is
correct and safe. To promote them, set `agents.business_id` with
`src.cli.register_agent --business-id` and then re-run the UPDATE below by
hand. That is deliberately not automated here.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f92dff5a4854"
down_revision: str | None = "5b5956228d48"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CANONICAL_SLUG = (
    "business_id IS NULL OR (business_id = lower(business_id) "
    "AND business_id = btrim(business_id) AND length(business_id) > 0)"
)


def upgrade() -> None:
    op.add_column(
        "agents", sa.Column("business_id", sa.String(length=64), nullable=True)
    )
    op.add_column(
        "bottlenecks", sa.Column("business_id", sa.String(length=64), nullable=True)
    )
    op.create_index(
        op.f("ix_agents_business_id"), "agents", ["business_id"], unique=False
    )
    op.create_index(
        op.f("ix_bottlenecks_business_id"),
        "bottlenecks",
        ["business_id"],
        unique=False,
    )
    op.create_check_constraint(
        "business_id_canonical", "agents", CANONICAL_SLUG
    )
    op.create_check_constraint(
        "business_id_canonical", "bottlenecks", CANONICAL_SLUG
    )

    # A no-op on the current database: `agents.business_id` is created all-NULL
    # in this very migration, so this sets NULL -> NULL. Kept because it is
    # correct, idempotent and re-runnable by hand once an operator has set a
    # business on an agent.
    op.execute(
        """
        UPDATE bottlenecks b
           SET business_id = a.business_id
          FROM agents a
         WHERE a.id = b.agent_id
           AND a.business_id IS NOT NULL
           AND b.business_id IS DISTINCT FROM a.business_id
        """
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_bottlenecks_business_id_canonical"),
        "bottlenecks",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_agents_business_id_canonical"), "agents", type_="check"
    )
    op.drop_index(op.f("ix_bottlenecks_business_id"), table_name="bottlenecks")
    op.drop_index(op.f("ix_agents_business_id"), table_name="agents")
    op.drop_column("bottlenecks", "business_id")
    op.drop_column("agents", "business_id")
