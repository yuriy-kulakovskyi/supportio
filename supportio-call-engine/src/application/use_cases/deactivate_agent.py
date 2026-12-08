"""Use case: an agent was deleted in the business service (the portal)."""

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from src.application.ports.log_context import LogContext
from src.application.services.agent_service import AgentService
from src.application.services.phone_number_service import PhoneNumberService

logger = logging.getLogger(__name__)

DeactivateOutcome = Literal["applied", "stale", "unknown"]


@dataclass(frozen=True, slots=True)
class DeactivateAgentCommand:
    external_id: str
    vapi_assistant_id: str | None
    updated_at: datetime


class DeactivateAgentUseCase:
    def __init__(
        self,
        agent_service: AgentService,
        phone_number_service: PhoneNumberService,
        log_context: LogContext,
    ) -> None:
        self._agents = agent_service
        self._phone_numbers = phone_number_service
        self._log_context = log_context

    async def execute(self, command: DeactivateAgentCommand) -> DeactivateOutcome:
        """Stop the agent taking calls and free its numbers; its calls, cases
        and caller profiles stay. An agent this service never knew, or a
        message no newer than the last one applied, changes nothing."""
        async with self._agents.business_sync_lock(
            command.vapi_assistant_id, command.external_id, []
        ):
            agent = await self._agents.find_from_business(
                command.vapi_assistant_id, command.external_id
            )
            if agent is None:
                logger.info("Deactivation for an unknown agent dropped")
                return "unknown"
            self._log_context.bind_agent(agent.id)
            self._log_context.bind_business(agent.business_id)
            if agent.is_stale(command.updated_at):
                logger.info("Stale agent deactivation dropped")
                return "stale"

            await self._agents.deactivate_from_business(agent, command.updated_at)
            await self._phone_numbers.release_all(agent.id)

        logger.info("Agent deactivated by the business service")
        return "applied"
