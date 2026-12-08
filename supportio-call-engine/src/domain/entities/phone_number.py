import uuid
from dataclasses import dataclass, field, replace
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
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    @property
    def country_code(self) -> str:
        return self.number.country_code

    def reassigned(self, *, provider: str, agent_id: uuid.UUID) -> PhoneNumber:
        """This number routed to `agent_id` through `provider`.

        provider_sid, label, is_active and created_at are kept: they belong to
        the number, not to whichever agent it happens to route to.
        """
        return replace(self, provider=provider, agent_id=agent_id)

    def routed_by_business(
        self,
        *,
        provider: str,
        provider_sid: str | None,
        label: str | None,
        agent_id: uuid.UUID,
    ) -> PhoneNumber:
        """This number as the business service lists it for `agent_id`.

        The business service bought the number, so its provider details are
        the truth; is_active and created_at stay the engine's.
        """
        return replace(
            self,
            provider=provider,
            provider_sid=provider_sid,
            label=label,
            agent_id=agent_id,
        )

    def assign_to(self, agent_id: uuid.UUID) -> None:
        self.agent_id = agent_id

    def release(self) -> None:
        self.agent_id = None

    def is_routable(self) -> bool:
        return self.is_active and self.agent_id is not None
