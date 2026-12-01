"""Maps an inbound call to the agent, and the business, that should answer it."""

import uuid

from src.domain.errors.routing import (
    AgentInactiveError,
    AgentNotFoundError,
    BusinessNotAssignedError,
    CallRoutingError,
    PhoneNumberNotFoundError,
    PhoneNumberNotRoutableError,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.agent_repository import AgentRepository
from src.infrastructure.repositories.phone_number_repository import (
    PhoneNumberRepository,
)

__all__ = [
    "AgentInactiveError",
    "AgentNotFoundError",
    "BusinessNotAssignedError",
    "CallRoutingError",
    "CallRoutingService",
    "PhoneNumberNotFoundError",
    "PhoneNumberNotRoutableError",
]


class CallRoutingService:
    def __init__(
        self,
        phone_number_repository: PhoneNumberRepository,
        agent_repository: AgentRepository,
    ) -> None:
        self._phone_numbers = phone_number_repository
        self._agents = agent_repository

    async def resolve_agent_id(self, number: E164Number) -> uuid.UUID:
        """The agent assigned to a dialled number.

        Raises a CallRoutingError saying why when the number is not routable.
        """
        phone_number = await self._phone_numbers.get_by_number(number)
        if phone_number is None:
            raise PhoneNumberNotFoundError(number)
        # is_routable() already rules out a missing agent; the explicit check
        # only lets the type checker see it.
        if not phone_number.is_routable() or phone_number.agent_id is None:
            raise PhoneNumberNotRoutableError(number)
        agent = await self._agents.get(phone_number.agent_id)
        if agent is None:
            raise AgentNotFoundError(phone_number.agent_id)
        if not agent.is_active:
            raise AgentInactiveError(phone_number.agent_id)
        return phone_number.agent_id

    async def registered_agent_id(self, number: E164Number) -> uuid.UUID:
        """The agent a number points at, whether or not it could take a call.

        For operator tooling that prepares an agent before it goes live, such
        as loading its knowledge: an inactive number or agent is fine there.
        """
        phone_number = await self._phone_numbers.get_by_number(number)
        if phone_number is None:
            raise PhoneNumberNotFoundError(number)
        if phone_number.agent_id is None:
            raise PhoneNumberNotRoutableError(number)
        return phone_number.agent_id

    async def resolve_business_id(self, agent_id: uuid.UUID) -> BusinessSlug:
        """The business this agent shares its learning with.

        Raises AgentNotFoundError when the agent does not exist, and
        BusinessNotAssignedError when it has no business -- the latter means
        'share with nobody but itself' to callers that choose to carry on.
        """
        agent = await self._agents.get(agent_id)
        if agent is None:
            raise AgentNotFoundError(agent_id)
        if agent.business_id is None:
            raise BusinessNotAssignedError(agent_id)
        return agent.business_id
