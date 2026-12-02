import uuid

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CallerProfileModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """What one agent knows about one caller, across calls."""

    __tablename__ = "caller_profiles"

    # Scoped like call history: per agent, so one agent's callers are never
    # described to another.
    agent_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("agents.id", ondelete="CASCADE"),
        nullable=False,
    )
    caller_number: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str | None] = mapped_column(String(100))

    __table_args__ = (
        # One profile per caller per agent; also the lookup index.
        UniqueConstraint("agent_id", "caller_number"),
    )

    def __repr__(self) -> str:
        return f"<CallerProfileModel id={self.id} agent_id={self.agent_id}>"
