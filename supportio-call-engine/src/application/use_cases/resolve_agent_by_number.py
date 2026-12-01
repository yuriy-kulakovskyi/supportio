"""Use case: find the agent behind a phone number, and the business it shares with.

For operator tooling that is pointed at an agent by its number. Raises a
`CallRoutingError` saying why when the number leads to no usable agent.
"""

from dataclasses import dataclass

from src.application.services.agent_service import AgentService
from src.application.services.call_routing_service import CallRoutingService
from src.domain.entities.agent import Agent
from src.domain.errors.routing import AgentNotFoundError, BusinessNotAssignedError
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number


@dataclass(frozen=True, slots=True)
class ResolveAgentByNumberQuery:
    number: E164Number
    # True: only an agent a call could reach right now, exactly as a live
    # call is routed. False: any agent the number is registered to, active
    # or not -- for preparing an agent before it takes calls.
    require_routable: bool = True


@dataclass(frozen=True, slots=True)
class ResolvedAgent:
    agent: Agent
    # None when the agent has no business; `no_business_reason` then says so.
    business_id: BusinessSlug | None
    no_business_reason: str | None = None


class ResolveAgentByNumberUseCase:
    def __init__(
        self, call_routing: CallRoutingService, agent_service: AgentService
    ) -> None:
        self._call_routing = call_routing
        self._agents = agent_service

    async def execute(self, query: ResolveAgentByNumberQuery) -> ResolvedAgent:
        if query.require_routable:
            agent_id = await self._call_routing.resolve_agent_id(query.number)
        else:
            agent_id = await self._call_routing.registered_agent_id(query.number)

        agent = await self._agents.get(agent_id)
        if agent is None:
            raise AgentNotFoundError(agent_id)

        try:
            business_id = await self._call_routing.resolve_business_id(agent_id)
        except BusinessNotAssignedError as exc:
            return ResolvedAgent(agent, None, no_business_reason=str(exc))
        return ResolvedAgent(agent, business_id)
