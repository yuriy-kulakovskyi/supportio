"""Use case: apply an agent the business service (the portal) created or changed."""

import logging
from dataclasses import dataclass, field
from typing import Literal

from src.application.ports.log_context import LogContext
from src.application.services.agent_service import AgentService
from src.application.services.phone_number_service import (
    NumberRoute,
    PhoneNumberService,
)
from src.domain.entities.agent import AgentSnapshot

logger = logging.getLogger(__name__)

UpsertOutcome = Literal["applied", "stale"]


@dataclass(frozen=True, slots=True)
class UpsertAgentFromBusinessCommand:
    snapshot: AgentSnapshot
    numbers: list[NumberRoute]
    # Raw, only on create and rotation; only its hash is stored. Kept out of
    # repr so it cannot reach a log line.
    webhook_secret: str | None = field(default=None, repr=False)


class UpsertAgentFromBusinessUseCase:
    def __init__(
        self,
        agent_service: AgentService,
        phone_number_service: PhoneNumberService,
        log_context: LogContext,
    ) -> None:
        self._agents = agent_service
        self._phone_numbers = phone_number_service
        self._log_context = log_context

    async def execute(self, command: UpsertAgentFromBusinessCommand) -> UpsertOutcome:
        """Create or update the agent and route exactly its listed numbers to it.

        A snapshot no newer than the last one applied is dropped, so a
        redelivered or overtaken message changes nothing.
        """
        snapshot = command.snapshot
        self._log_context.bind_business(snapshot.business_id)
        async with self._agents.business_sync_lock(
            snapshot.vapi_assistant_id,
            snapshot.external_id,
            [route.number for route in command.numbers],
        ):
            existing = await self._agents.find_from_business(
                snapshot.vapi_assistant_id, snapshot.external_id
            )
            if existing is not None and existing.is_stale(snapshot.updated_at):
                self._log_context.bind_agent(existing.id)
                logger.info("Stale agent snapshot dropped")
                return "stale"

            agent = await self._agents.apply_snapshot(
                existing, snapshot, command.webhook_secret
            )
            self._log_context.bind_agent(agent.id)
            await self._phone_numbers.route_only(agent.id, command.numbers)

        logger.info(
            "Agent %s from the business service (%d number(s)%s)",
            "created" if existing is None else "updated",
            len(command.numbers),
            ", new webhook secret" if command.webhook_secret else "",
        )
        return "applied"
