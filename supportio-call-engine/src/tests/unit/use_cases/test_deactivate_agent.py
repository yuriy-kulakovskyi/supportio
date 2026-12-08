from datetime import timedelta

from src.application.use_cases.deactivate_agent import (
    DeactivateAgentCommand,
    DeactivateAgentUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import agent_service, phone_number_service

LATER = NOW + timedelta(hours=1)


def setup() -> tuple[DeactivateAgentUseCase, Agent, PhoneNumber, FakeAgentRepository]:
    agent = Agent(
        name="Front desk",
        vapi_assistant_id="asst-1",
        external_id="portal-agent-1",
        source_updated_at=NOW,
        created_at=NOW,
    )
    number = PhoneNumber(
        number=E164Number("+12624042960"), agent_id=agent.id, created_at=NOW
    )
    clock = FixedClock()
    agents = FakeAgentRepository([agent])
    use_case = DeactivateAgentUseCase(
        agent_service(agents, clock),
        phone_number_service(FakePhoneNumberRepository([number]), clock),
        RecordingLogContext(),
    )
    return use_case, agent, number, agents


def command(
    updated_at=LATER, assistant_id: str | None = "asst-1", external_id="portal-agent-1"
):
    return DeactivateAgentCommand(
        external_id=external_id, vapi_assistant_id=assistant_id, updated_at=updated_at
    )


async def test_stops_the_agent_and_frees_its_numbers_but_keeps_it():
    use_case, agent, number, agents = setup()

    assert await use_case.execute(command()) == "applied"

    assert not agent.is_active
    assert number.agent_id is None
    assert agent.id in agents.agents


async def test_drops_a_deletion_no_newer_than_the_last_change():
    use_case, agent, number, _ = setup()

    assert await use_case.execute(command(updated_at=NOW)) == "stale"

    assert agent.is_active
    assert number.agent_id == agent.id


async def test_finds_the_agent_by_its_portal_id_without_an_assistant():
    use_case, agent, _, _ = setup()

    assert await use_case.execute(command(assistant_id=None)) == "applied"
    assert not agent.is_active


async def test_ignores_an_agent_it_never_knew():
    use_case, agent, _, _ = setup()

    outcome = await use_case.execute(
        command(assistant_id=None, external_id="never-synced")
    )

    assert outcome == "unknown"
    assert agent.is_active
