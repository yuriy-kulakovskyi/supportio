"""Agents: looking them up and registering them."""

import uuid
from contextlib import AbstractAsyncContextManager

from src.application.ports.clock import Clock
from src.application.ports.locks import Locks
from src.domain.entities.agent import Agent
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.agent_repository import AgentRepository


class AgentService:
    def __init__(
        self, agent_repository: AgentRepository, clock: Clock, locks: Locks
    ) -> None:
        self._agents = agent_repository
        self._clock = clock
        self._locks = locks

    def registration_lock(
        self, assistant_id: str, number: E164Number
    ) -> AbstractAsyncContextManager[None]:
        """Serialise registrations that touch the same assistant or number.

        Registering is check-then-write for both the agent and its number:
        without this, two concurrent registrations both see "not there yet"
        and the second one fails on the unique constraint instead of updating
        the row the first one created. Both keys are locked, so racing
        registrations of two assistants onto one number are serialised too.
        """
        return self._locks.hold(f"agent:{assistant_id}", f"phone-number:{number}")

    async def get(self, agent_id: uuid.UUID) -> Agent | None:
        return await self._agents.get(agent_id)

    async def find_by_assistant_id(self, assistant_id: str) -> Agent | None:
        return await self._agents.get_by_vapi_assistant_id(assistant_id)

    async def save(self, agent: Agent) -> Agent:
        return await self._agents.save(agent)

    async def register(
        self,
        *,
        name: str,
        assistant_id: str,
        system_prompt: str | None,
        business_id: BusinessSlug | None,
    ) -> Agent:
        """Create the agent mirroring `assistant_id`, or update it; safe to re-run.

        On an existing agent only the registration fields change; see
        `Agent.reregistered`.
        """
        existing = await self.find_by_assistant_id(assistant_id)
        if existing is None:
            agent = Agent(
                name=name,
                vapi_assistant_id=assistant_id,
                system_prompt=system_prompt or "",
                business_id=business_id,
                created_at=self._clock.now(),
            )
        else:
            agent = existing.reregistered(
                name=name, system_prompt=system_prompt, business_id=business_id
            )
        return await self.save(agent)
