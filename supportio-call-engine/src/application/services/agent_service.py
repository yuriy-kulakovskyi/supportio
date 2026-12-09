"""Agents: looking them up and registering them."""

import uuid
from contextlib import AbstractAsyncContextManager
from datetime import datetime

from src.application.ports.clock import Clock
from src.application.ports.locks import Locks
from src.domain.entities.agent import Agent, AgentSnapshot
from src.domain.errors.webhook_auth import (
    AgentHasNoSecretError,
    InactiveAgentError,
    MissingWebhookSecretError,
    UnknownAssistantError,
    WebhookSecretMismatchError,
)
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.agent_repository import AgentRepository


class AgentService:
    def __init__(
        self, agent_repository: AgentRepository, clock: Clock, locks: Locks
    ) -> None:
        self._agents = agent_repository
        self._clock = clock
        self._locks = locks

    def business_sync_lock(
        self, assistant_id: str | None, external_id: str, numbers: list[E164Number]
    ) -> AbstractAsyncContextManager[None]:
        """Serialise changes from the business service that touch the same
        agent or numbers: applying one is check-then-write, and two
        deliveries of one change may arrive at once.
        """
        keys = [f"agent-external:{external_id}"]
        if assistant_id:
            keys.append(f"agent:{assistant_id}")
        keys.extend(f"phone-number:{number}" for number in numbers)
        return self._locks.hold(*keys)

    async def find_from_business(
        self, assistant_id: str | None, external_id: str
    ) -> Agent | None:
        """The agent a business service message is about: by its Vapi
        assistant first, then by the business service's own id."""
        if assistant_id:
            agent = await self.find_by_assistant_id(assistant_id)
            if agent is not None:
                return agent
        return await self._agents.get_by_external_id(external_id)

    async def apply_snapshot(
        self,
        agent: Agent | None,
        snapshot: AgentSnapshot,
        webhook_secret: str | None,
    ) -> Agent:
        """Create the agent or bring it up to `snapshot`. A new secret
        replaces the current one, which stays valid for a grace period."""
        now = self._clock.now()
        if agent is None:
            agent = Agent.from_snapshot(snapshot, now)
        else:
            agent.apply_snapshot(snapshot, now)
        if webhook_secret is not None:
            agent.rotate_webhook_secret(webhook_secret, now)
        return await self.save(agent)

    async def deactivate_from_business(
        self, agent: Agent, updated_at: datetime
    ) -> Agent:
        agent.deactivated_by_business(updated_at, self._clock.now())
        return await self.save(agent)

    async def get(self, agent_id: uuid.UUID) -> Agent | None:
        return await self._agents.get(agent_id)

    async def find_by_assistant_id(self, assistant_id: str) -> Agent | None:
        return await self._agents.get_by_vapi_assistant_id(assistant_id)

    async def authenticate(self, assistant_id: str | None, secret: str | None) -> Agent:
        """The agent behind `assistant_id`, if `secret` is one it accepts now.

        Raises a `WebhookAuthenticationError` naming the first check that
        failed, in a fixed order, so the reason logged is always the same for
        the same request.
        """
        if not secret:
            raise MissingWebhookSecretError()
        agent = await self.find_by_assistant_id(assistant_id) if assistant_id else None
        if agent is None:
            raise UnknownAssistantError()
        if not agent.is_active:
            raise InactiveAgentError()
        if agent.webhook_secret_hash is None:
            raise AgentHasNoSecretError()
        if not agent.accepts_webhook_secret(secret, self._clock.now()):
            raise WebhookSecretMismatchError()
        return agent

    async def save(self, agent: Agent) -> Agent:
        return await self._agents.save(agent)
