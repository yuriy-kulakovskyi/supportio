import uuid
from dataclasses import dataclass, field
from datetime import datetime

from src.domain.value_objects.phone import E164Number


@dataclass(slots=True)
class PhoneNumber:
    """A provisioned number that routes inbound calls to an agent."""

    number: E164Number
    provider: str = "twilio"
    provider_sid: str | None = None
    label: str | None = None
    is_active: bool = True

    agent_id: uuid.UUID | None = None

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @property
    def country_code(self) -> str:
        return self.number.country_code

    def assign_to(self, agent_id: uuid.UUID) -> None:
        self.agent_id = agent_id

    def release(self) -> None:
        self.agent_id = None

    def is_routable(self) -> bool:
        return self.is_active and self.agent_id is not None
