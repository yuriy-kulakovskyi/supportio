"""Maps an inbound call to the agent, and the business, that should answer it."""

import uuid

from src.domain.repositories.agent_repository import AgentRepository
from src.domain.repositories.phone_number_repository import PhoneNumberRepository
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number


class CallRoutingService:
    def __init__(
        self,
        phone_number_repository: PhoneNumberRepository,
        agent_repository: AgentRepository,
    ) -> None:
        self._phone_numbers = phone_number_repository
        self._agents = agent_repository

    async def resolve_agent_id(self, number: E164Number) -> uuid.UUID | None:
        """The agent assigned to a dialled number, if it is routable."""
        phone_number = await self._phone_numbers.get_by_number(number)
        if phone_number is None or not phone_number.is_routable():
            return None
        agent = await self._agents.get(phone_number.agent_id)
        if agent is None or not agent.is_active:
            return None
        return phone_number.agent_id

    async def resolve_business_id(self, agent_id: uuid.UUID) -> BusinessSlug | None:
        """The business this agent shares its learning with.

        None when the agent has no business, or does not exist -- both mean
        'share with nobody but itself'.
        """
        agent = await self._agents.get(agent_id)
        return agent.business_id if agent else None
