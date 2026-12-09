"""Use case: decide whether a webhook call really comes from one of our assistants.

Vapi sends the secret configured on the assistant with every call; the
agent mirroring that assistant must accept it. Anything else is refused
before any of the call's content is looked at.
"""

import hmac
import logging
from dataclasses import dataclass, field

from src.application.services.agent_service import AgentService
from src.domain.entities.agent import Agent
from src.domain.errors.webhook_auth import WebhookAuthenticationError

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class AuthenticateWebhookCommand:
    assistant_id: str | None
    # Raw, as received. Kept out of repr so it cannot reach a log line.
    secret: str | None = field(default=None, repr=False)
    # The assistant-request that starts a call: no assistant yet, so it
    # carries the shared routing secret instead of an agent's.
    routing: bool = False


@dataclass(frozen=True, slots=True)
class WebhookAuthentication:
    accepted: bool
    # The agent the secret belongs to; None when refused, or when checking
    # is switched off.
    agent: Agent | None = None
    # A fixed code saying which check failed; None when accepted.
    reason: str | None = None


class AuthenticateWebhookUseCase:
    def __init__(
        self,
        agent_service: AgentService,
        *,
        enabled: bool = True,
        routing_secret: str | None = None,
    ) -> None:
        self._agents = agent_service
        self._enabled = enabled
        self._routing_secret = routing_secret

    async def execute(
        self, command: AuthenticateWebhookCommand
    ) -> WebhookAuthentication:
        if not self._enabled:
            return WebhookAuthentication(accepted=True)
        if command.routing:
            return self._authenticate_routing(command.secret)
        try:
            agent = await self._agents.authenticate(
                command.assistant_id, command.secret
            )
        except WebhookAuthenticationError as exc:
            # The reason code only: never the secret, nor anything about it.
            logger.warning("Webhook call refused: %s", exc.reason)
            return WebhookAuthentication(accepted=False, reason=exc.reason)
        return WebhookAuthentication(accepted=True, agent=agent)

    def _authenticate_routing(self, secret: str | None) -> WebhookAuthentication:
        if self._routing_secret is None:
            reason = "routing_secret_not_configured"
        elif secret is None:
            reason = "missing_secret"
        # Constant time, so the time taken says nothing about the secret.
        elif hmac.compare_digest(secret.encode(), self._routing_secret.encode()):
            return WebhookAuthentication(accepted=True)
        else:
            reason = "routing_secret_mismatch"
        logger.warning("Webhook call refused: %s", reason)
        return WebhookAuthentication(accepted=False, reason=reason)
