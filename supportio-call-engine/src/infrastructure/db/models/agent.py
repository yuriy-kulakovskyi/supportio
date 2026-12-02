from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from src.infrastructure.db.models.phone_number import PhoneNumberModel


class AgentModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "agents"

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    vapi_assistant_id: Mapped[str | None] = mapped_column(
        String(128), unique=True, index=True
    )
    # The business this agent belongs to. Owned by another service in another
    # database: no ForeignKey, no join, and this service never validates that
    # the business exists.
    business_id: Mapped[str | None] = mapped_column(String(64), index=True)

    # The business service's id for this agent; never generated here.
    external_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    # `updated_at` of the last change applied from the business service.
    source_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # SHA-256 hex digests of the webhook secret; the raw value is never stored.
    webhook_secret_hash: Mapped[str | None] = mapped_column(String(64))
    previous_webhook_secret_hash: Mapped[str | None] = mapped_column(String(64))
    previous_secret_valid_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    system_prompt: Mapped[str] = mapped_column(Text, nullable=False, default="")
    greeting: Mapped[str | None] = mapped_column(Text)

    llm_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default="llama-3.3-70b-versatile"
    )
    temperature: Mapped[float] = mapped_column(Float, nullable=False, default=0.7)
    voice: Mapped[str | None] = mapped_column(String(128))
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")

    max_call_duration: Mapped[int] = mapped_column(Integer, nullable=False, default=600)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # numbers survive agent deletion (FK is ON DELETE SET NULL)
    phone_numbers: Mapped[list[PhoneNumberModel]] = relationship(
        back_populates="agent",
        passive_deletes=True,
    )

    # The read path compares in SQL, so canonical form has to be a database
    # invariant: a hand-written 'ACME' would never match a normalised 'acme'
    # query, and would fail silently by simply never appearing. NULL satisfies
    # a CHECK, so the nullable column is unaffected.
    __table_args__ = (
        CheckConstraint(
            "business_id IS NULL OR (business_id = lower(business_id) "
            "AND business_id = btrim(business_id) AND length(business_id) > 0)",
            # The 'ck' naming convention prefixes 'ck_agents_' itself.
            name="business_id_canonical",
        ),
    )

    def __repr__(self) -> str:
        return f"<AgentModel id={self.id} name={self.name!r}>"
