"""knowledge belongs to the business

Revision ID: ac196a746e09
Revises: 30aff769726b
Create Date: 2026-12-02 10:10:00.000000

An agent now answers from its business's knowledge plus its own business-less
chunks, the same scope resolved cases already use.

* `business_id` is backfilled from the owning agent. A business with several
  agents therefore keeps one copy per agent until its next full replace.
* `agent_id` becomes nullable and its foreign key `SET NULL`, so business
  knowledge survives the agent it was loaded through.
* A business-less chunk would be left owning nothing, so a trigger deletes
  those before their agent goes: the old `CASCADE`, for them alone. The
  `has_owner` check is what guarantees no row is ever left without either.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "ac196a746e09"
down_revision: str | None = "30aff769726b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CANONICAL_SLUG = (
    "business_id IS NULL OR (business_id = lower(business_id) "
    "AND business_id = btrim(business_id) AND length(business_id) > 0)"
)
FK_NAME = "fk_knowledge_agent_id_agents"


def upgrade() -> None:
    op.add_column(
        "knowledge", sa.Column("business_id", sa.String(length=64), nullable=True)
    )
    op.create_index(
        op.f("ix_knowledge_business_id"), "knowledge", ["business_id"], unique=False
    )
    op.execute(
        """
        UPDATE knowledge k
           SET business_id = a.business_id
          FROM agents a
         WHERE a.id = k.agent_id
           AND a.business_id IS NOT NULL
        """
    )
    op.create_check_constraint("business_id_canonical", "knowledge", CANONICAL_SLUG)
    op.create_check_constraint(
        "has_owner", "knowledge", "business_id IS NOT NULL OR agent_id IS NOT NULL"
    )

    op.alter_column("knowledge", "agent_id", nullable=True)
    op.drop_constraint(FK_NAME, "knowledge", type_="foreignkey")
    op.create_foreign_key(
        FK_NAME, "knowledge", "agents", ["agent_id"], ["id"], ondelete="SET NULL"
    )

    op.execute(
        """
        CREATE FUNCTION knowledge_delete_agent_owned() RETURNS trigger AS $$
        BEGIN
            DELETE FROM knowledge WHERE agent_id = OLD.id AND business_id IS NULL;
            RETURN OLD;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER agents_delete_own_knowledge
        BEFORE DELETE ON agents
        FOR EACH ROW EXECUTE FUNCTION knowledge_delete_agent_owned()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER agents_delete_own_knowledge ON agents")
    op.execute("DROP FUNCTION knowledge_delete_agent_owned()")

    # The old schema cannot hold a chunk without an agent: chunks that only a
    # business owns have nowhere to go and are dropped.
    op.execute("DELETE FROM knowledge WHERE agent_id IS NULL")
    op.drop_constraint(FK_NAME, "knowledge", type_="foreignkey")
    op.create_foreign_key(
        FK_NAME, "knowledge", "agents", ["agent_id"], ["id"], ondelete="CASCADE"
    )
    op.alter_column("knowledge", "agent_id", nullable=False)

    op.drop_constraint(op.f("ck_knowledge_has_owner"), "knowledge", type_="check")
    op.drop_constraint(
        op.f("ck_knowledge_business_id_canonical"), "knowledge", type_="check"
    )
    op.drop_index(op.f("ix_knowledge_business_id"), table_name="knowledge")
    op.drop_column("knowledge", "business_id")
