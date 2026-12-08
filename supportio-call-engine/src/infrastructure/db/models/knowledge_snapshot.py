from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.base import Base


class KnowledgeSnapshotModel(Base):
    """One row per business: the business service's time of the last
    knowledge snapshot applied. No TimestampMixin: its `updated_at` would be
    the row's, and this table's `updated_at` is the snapshot's."""

    __tablename__ = "business_knowledge_snapshots"

    # Owned by another service: no ForeignKey, as on `knowledge`.
    business_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # No default: the service that creates the row sets it from its Clock.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "business_id = lower(business_id) AND business_id = btrim(business_id) "
            "AND length(business_id) > 0",
            name="business_id_canonical",
        ),
    )
