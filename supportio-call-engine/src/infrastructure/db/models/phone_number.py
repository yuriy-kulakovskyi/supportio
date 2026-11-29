import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.infrastructure.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from src.infrastructure.db.models.agent import AgentModel


class PhoneNumberModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "phone_numbers"

    # E.164, e.g. +380671234567
    number: Mapped[str] = mapped_column(
        String(32), nullable=False, unique=True, index=True
    )
    label: Mapped[str | None] = mapped_column(String(255))
    country_code: Mapped[str | None] = mapped_column(String(8))

    provider: Mapped[str] = mapped_column(String(64), nullable=False, default="twilio")
    provider_sid: Mapped[str | None] = mapped_column(String(128), unique=True)

    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("agents.id", ondelete="SET NULL"),
        index=True,
    )
    agent: Mapped["AgentModel | None"] = relationship(back_populates="phone_numbers")

    def __repr__(self) -> str:
        return f"<PhoneNumberModel id={self.id} number={self.number!r}>"
