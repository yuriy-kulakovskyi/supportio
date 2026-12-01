import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.config import settings
from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from src.infrastructure.db.models.agent import AgentModel


class CallModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A finished call, embedded so later calls can recall it."""

    __tablename__ = "calls"

    agent_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("agents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    agent: Mapped[AgentModel] = relationship()

    vapi_call_id: Mapped[str] = mapped_column(
        String(128), nullable=False, unique=True, index=True
    )
    # Null when the caller withheld their number.
    caller_number: Mapped[str | None] = mapped_column(String(32), index=True)

    transcript: Mapped[str] = mapped_column(Text, nullable=False, default="")
    summary: Mapped[str | None] = mapped_column(Text)

    embedding: Mapped[list[float] | None] = mapped_column(
        Vector(settings.embedding_dim)
    )
    embedding_model: Mapped[str | None] = mapped_column(String(128))

    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        # Recall always filters by agent + caller before ranking.
        Index("ix_calls_agent_id_caller_number", "agent_id", "caller_number"),
        Index(
            "ix_calls_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    def __repr__(self) -> str:
        return f"<CallModel id={self.id} vapi_call_id={self.vapi_call_id!r}>"
