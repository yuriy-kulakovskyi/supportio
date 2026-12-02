from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.base import Base, UUIDPrimaryKeyMixin


class OutboxMessageModel(Base, UUIDPrimaryKeyMixin):
    """Follow-up work for the worker, written in the same transaction as its cause.

    No foreign keys on purpose: a message may outlive what it points at (a
    deleted agent's calls go with it), and the worker treats that as nothing
    left to do rather than an error.
    """

    __tablename__ = "outbox"

    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    type: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    dedupe_key: Mapped[str | None] = mapped_column(String(128))

    status: Mapped[str] = mapped_column(String(16), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False)
    available_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        # The claim query: due pending messages, oldest first. Partial, so
        # the done rows that pile up never make it slower.
        Index(
            "ix_outbox_pending_available_at",
            "available_at",
            postgresql_where=text("status = 'pending'"),
        ),
        Index("ix_outbox_status", "status"),
        # The dedupe check on insert. Not unique: while one message is being
        # processed a duplicate may be added, and when the first then goes
        # back to pending for a retry the two must be able to coexist.
        Index(
            "ix_outbox_pending_type_dedupe_key",
            "type",
            "dedupe_key",
            postgresql_where=text("status = 'pending'"),
        ),
    )

    def __repr__(self) -> str:
        return f"<OutboxMessageModel id={self.id} type={self.type!r}>"
