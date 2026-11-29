"""Use case: register a Vapi assistant and the phone number that routes to it."""

from dataclasses import dataclass, replace

from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.repositories.agent_repository import AgentRepository
from src.domain.repositories.phone_number_repository import PhoneNumberRepository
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


class RegisterAgentUseCase:
    def __init__(
        self,
        agent_repository: AgentRepository,
        phone_number_repository: PhoneNumberRepository,
    ) -> None:
        self._agents = agent_repository
        self._phone_numbers = phone_number_repository

    async def execute(
        self, command: RegisterAgentCommand
    ) -> tuple[Agent, PhoneNumber]:
        """Create or update the agent and its number; safe to re-run.

        On an existing agent only the fields in the command change. Everything
        else (model, voice, greeting, limits, is_active) is kept as it is:
        `save()` merges the whole row, so starting from a fresh `Agent` would
        silently reset them to their defaults.
        """
        existing = await self._agents.get_by_vapi_assistant_id(command.assistant_id)

        if existing is None:
            agent = Agent(
                name=command.name,
                vapi_assistant_id=command.assistant_id,
                system_prompt=command.system_prompt or "",
                business_id=command.business_id,
            )
        else:
            agent = replace(
                existing,
                name=command.name,
                # Omitting either value must never unset it: this command is
                # re-run routinely, and a lost business would silently
                # un-share the agent's whole case base.
                system_prompt=command.system_prompt
                if command.system_prompt is not None
                else existing.system_prompt,
                business_id=command.business_id
                if command.business_id is not None
                else existing.business_id,
            )
        agent = await self._agents.save(agent)

        existing_number = await self._phone_numbers.get_by_number(command.number)
        if existing_number is None:
            phone_number = PhoneNumber(
                number=command.number, provider=command.provider, agent_id=agent.id
            )
        else:
            # Same reason as above: keep provider_sid, label and is_active.
            phone_number = replace(
                existing_number, provider=command.provider, agent_id=agent.id
            )
        phone_number = await self._phone_numbers.save(phone_number)

        return agent, phone_number
