"""Use case: register a Vapi assistant and the phone number that routes to it."""

from dataclasses import dataclass, field

from src.application.services.agent_service import AgentService
from src.application.services.phone_number_service import PhoneNumberService
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number


@dataclass(frozen=True, slots=True)
class RegisterAgentCommand:
    name: str
    assistant_id: str
    number: E164Number
    provider: str
    # None means "leave unchanged" on an agent that already exists.
    system_prompt: str | None = None
    business_id: BusinessSlug | None = None
    external_id: str | None = None
    # Raw; only its hash is stored. A new one starts a grace period for the
    # one it replaces. Kept out of repr so it cannot reach a log line.
    webhook_secret: str | None = field(default=None, repr=False)


class RegisterAgentUseCase:
    def __init__(
        self,
        agent_service: AgentService,
        phone_number_service: PhoneNumberService,
    ) -> None:
        self._agents = agent_service
        self._phone_numbers = phone_number_service

    async def execute(self, command: RegisterAgentCommand) -> tuple[Agent, PhoneNumber]:
        """Create or update the agent and its number; safe to re-run.

        On an existing agent or number only the fields in the command change;
        everything else is kept as it is. Concurrent registrations of the same
        assistant or number wait for each other instead of racing to insert.
        """
        async with self._agents.registration_lock(command.assistant_id, command.number):
            agent = await self._agents.register(
                name=command.name,
                assistant_id=command.assistant_id,
                system_prompt=command.system_prompt,
                business_id=command.business_id,
                external_id=command.external_id,
                webhook_secret=command.webhook_secret,
            )
            phone_number = await self._phone_numbers.assign(
                command.number, provider=command.provider, agent_id=agent.id
            )
        return agent, phone_number
