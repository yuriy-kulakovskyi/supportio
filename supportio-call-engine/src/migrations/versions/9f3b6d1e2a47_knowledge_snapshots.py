"""knowledge snapshots from the business service

Revision ID: 9f3b6d1e2a47
Revises: 4d8e2b7a91c3
Create Date: 2026-12-08 14:00:00.000000

The portal sends a business's whole knowledge on every change. Each business
gets a row with the time of the last snapshot applied, so an older or
repeated one is dropped. Every chunk gets the hash of its text, so a snapshot
reuses the embeddings of text that did not change instead of embedding the
whole knowledge base again. Existing rows are hashed here, in SQL, the same
way the code does it (sha256 of the UTF-8 text, hex).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "9f3b6d1e2a47"
down_revision: str | None = "4d8e2b7a91c3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "business_knowledge_snapshots",
        sa.Column("business_id", sa.String(length=64), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "business_id = lower(business_id) AND business_id = btrim(business_id) "
            "AND length(business_id) > 0",
            name=op.f("ck_business_knowledge_snapshots_business_id_canonical"),
        ),
        sa.PrimaryKeyConstraint(
            "business_id", name=op.f("pk_business_knowledge_snapshots")
        ),
    )

    op.add_column(
        "knowledge", sa.Column("content_hash", sa.String(length=64), nullable=True)
    )
    op.execute(
        "UPDATE knowledge "
        "SET content_hash = encode(sha256(convert_to(content, 'UTF8')), 'hex')"
    )
    op.alter_column("knowledge", "content_hash", nullable=False)
    op.create_index(
        "ix_knowledge_business_id_content_hash",
        "knowledge",
        ["business_id", "content_hash"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_knowledge_business_id_content_hash", table_name="knowledge")
    op.drop_column("knowledge", "content_hash")
    op.drop_table("business_knowledge_snapshots")
