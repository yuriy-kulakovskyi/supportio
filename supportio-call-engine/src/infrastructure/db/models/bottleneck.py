import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.config import settings
from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class BottleneckModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A problem this agent resolved on a past call, kept so it can resolve it again."""

    __tablename__ = "bottlenecks"

    # NULL for a case the business entered itself, which no agent learned.
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("agents.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    # 'call' (learned by an agent) or 'business' (entered by the business).
    # Each kind is only ever replaced by its own source.
    source: Mapped[str] = mapped_column(
        String(16), nullable=False, default="call", server_default="call"
    )
    # The sharing scope: agents of the SAME business learn from each other.
    # `agent_id` above stays as provenance -- which agent learned it.
    # NULL means 'no business known', which falls back to agent-only sharing.
    business_id: Mapped[str | None] = mapped_column(String(64), index=True)

    # Null once the call row is gone: the learning outlives the raw call.
    call_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("calls.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    problem: Mapped[str] = mapped_column(Text, nullable=False)
    resolution: Mapped[str] = mapped_column(Text, nullable=False)

    # When the call that taught this ended.
    occurred_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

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
        Index(
            "ix_bottlenecks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        # Canonical form as a database invariant: the read path compares
        # `business_id` in SQL, so a row holding 'ACME' would silently never
        # match a normalised 'acme' query.
        CheckConstraint(
            "business_id IS NULL OR (business_id = lower(business_id) "
            "AND business_id = btrim(business_id) AND length(business_id) > 0)",
            # The 'ck' naming convention prefixes 'ck_bottlenecks_' itself.
            name="business_id_canonical",
        ),
        CheckConstraint("source IN ('call', 'business')", name="source_known"),
        CheckConstraint(
            "source <> 'business' OR business_id IS NOT NULL",
            name="business_source_has_business",
        ),
        CheckConstraint(
            "source <> 'call' OR agent_id IS NOT NULL",
            name="call_source_has_agent",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<BottleneckModel id={self.id} agent_id={self.agent_id} "
            f"business_id={self.business_id!r}>"
        )
