"""add bottlenecks table

Revision ID: 5b5956228d48
Revises: eca47c63d5c6
Create Date: 2026-11-27 23:24:03.341101

"""

from collections.abc import Sequence

import pgvector.sqlalchemy
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from src.config import settings

revision: str = "5b5956228d48"
down_revision: str | None = "eca47c63d5c6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "bottlenecks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("call_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("problem", sa.Text(), nullable=False),
        sa.Column("resolution", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "extra",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        # Width comes from settings, never a literal: a hardcoded dimension
        # silently diverges from the embedding model in use.
        sa.Column(
            "embedding",
            pgvector.sqlalchemy.Vector(settings.embedding_dim),
            nullable=False,
        ),
        sa.Column("embedding_model", sa.String(length=128), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_bottlenecks_agent_id_agents"),
            ondelete="CASCADE",
        ),
        # The learning outlives the raw call row it came from.
        sa.ForeignKeyConstraint(
            ["call_id"],
            ["calls.id"],
            name=op.f("fk_bottlenecks_call_id_calls"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bottlenecks")),
    )
    op.create_index(
        op.f("ix_bottlenecks_agent_id"), "bottlenecks", ["agent_id"], unique=False
    )
    op.create_index(
        op.f("ix_bottlenecks_call_id"), "bottlenecks", ["call_id"], unique=False
    )
    op.create_index(
        "ix_bottlenecks_embedding_hnsw",
        "bottlenecks",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_with={"m": 16, "ef_construction": 64},
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )


def downgrade() -> None:
    op.drop_index("ix_bottlenecks_embedding_hnsw", table_name="bottlenecks")
    op.drop_index(op.f("ix_bottlenecks_call_id"), table_name="bottlenecks")
    op.drop_index(op.f("ix_bottlenecks_agent_id"), table_name="bottlenecks")
    op.drop_table("bottlenecks")
