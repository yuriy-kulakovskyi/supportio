import uuid
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.config import settings
from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class KnowledgeModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Vector table: one embedded chunk of a business's or an agent's knowledge.

    Deleting an agent sets `agent_id` to NULL, so its business's knowledge
    survives. Its business-less rows would then belong to nobody, so a
    trigger on `agents` (see the migration that added `business_id` here)
    deletes those first.
    """

    __tablename__ = "knowledge"

    # Owned by another service: no ForeignKey, as on `agents`.
    business_id: Mapped[str | None] = mapped_column(String(64), index=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("agents.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    title: Mapped[str | None] = mapped_column(String(512))
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # sha256 of `content`, hex: how a snapshot finds the embeddings it can
    # reuse instead of embedding unchanged text again.
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    source: Mapped[str | None] = mapped_column(String(512))
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    extra: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default="{}"
    )

    embedding: Mapped[list[float]] = mapped_column(
        Vector(settings.embedding_dim), nullable=False
    )
    embedding_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default=settings.embedding_model
    )

    __table_args__ = (
        Index("ix_knowledge_business_id_content_hash", "business_id", "content_hash"),
        Index(
            "ix_knowledge_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        CheckConstraint(
            "business_id IS NOT NULL OR agent_id IS NOT NULL",
            name="has_owner",
        ),
        CheckConstraint(
            "business_id IS NULL OR (business_id = lower(business_id) "
            "AND business_id = btrim(business_id) AND length(business_id) > 0)",
            name="business_id_canonical",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<KnowledgeModel id={self.id} agent_id={self.agent_id} "
            f"business_id={self.business_id!r}>"
        )
