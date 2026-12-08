from dataclasses import replace
from datetime import timedelta

from src.application.services.phone_number_service import NumberRoute
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessCommand,
    UpsertAgentFromBusinessUseCase,
)
from src.domain.entities.agent import Agent, AgentSnapshot
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import agent_service, phone_number_service

BUSINESS = BusinessSlug("684b9560-cd21-4ea2-ae14-b5107b470cda")
MAIN = E164Number("+12624042960")
SECOND = E164Number("+12624042961")
LATER = NOW + timedelta(hours=1)

SNAPSHOT = AgentSnapshot(
    external_id="portal-agent-1",
    vapi_assistant_id="asst-1",
    business_id=BUSINESS,
    name="Front desk",
    description="Bookings for Acme",
    system_prompt="You answer calls for Acme.",
    greeting="Hi!",
    voice="vapi:Elliot",
    language="en",
    llm_model="openai/gpt-oss-120b",
    temperature=0.7,
    max_call_duration=600,
    is_active=True,
    updated_at=NOW,
)


def route(number: E164Number, sid: str = "PN1") -> NumberRoute:
    return NumberRoute(number=number, provider="twilio", provider_sid=sid, label=None)


def make_use_case(
    agents: list[Agent] | None = None, numbers: list[PhoneNumber] | None = None
) -> tuple[
    UpsertAgentFromBusinessUseCase, FakeAgentRepository, FakePhoneNumberRepository
]:
    clock = FixedClock()
    agent_repo = FakeAgentRepository(agents)
    number_repo = FakePhoneNumberRepository(numbers)
    use_case = UpsertAgentFromBusinessUseCase(
        agent_service(agent_repo, clock),
        phone_number_service(number_repo, clock),
        RecordingLogContext(),
    )
    return use_case, agent_repo, number_repo


def command(
    snapshot: AgentSnapshot = SNAPSHOT,
    numbers: list[NumberRoute] | None = None,
    secret: str | None = None,
) -> UpsertAgentFromBusinessCommand:
    return UpsertAgentFromBusinessCommand(
        snapshot=snapshot,
        numbers=numbers if numbers is not None else [route(MAIN)],
        webhook_secret=secret,
    )


async def test_creates_the_agent_and_routes_its_number():
    use_case, agents, numbers = make_use_case()

    assert await use_case.execute(command(secret="first-secret")) == "applied"

    [agent] = agents.agents.values()
    assert agent.vapi_assistant_id == "asst-1"
    assert agent.description == "Bookings for Acme"
    assert agent.accepts_webhook_secret("first-secret", NOW)
    [number] = numbers.numbers.values()
    assert number.number == MAIN
    assert number.agent_id == agent.id
    assert number.provider_sid == "PN1"


async def test_updates_every_field_and_keeps_the_secret_without_a_new_one():
    use_case, agents, _ = make_use_case()
    await use_case.execute(command(secret="first-secret"))

    changed = replace(SNAPSHOT, name="Reception", greeting=None, updated_at=LATER)
    assert await use_case.execute(command(changed)) == "applied"

    [agent] = agents.agents.values()
    assert agent.name == "Reception"
    assert agent.greeting is None
    assert agent.accepts_webhook_secret("first-secret", LATER)


async def test_drops_a_snapshot_no_newer_than_the_last_one():
    use_case, agents, _ = make_use_case()
    await use_case.execute(command(replace(SNAPSHOT, updated_at=LATER)))

    old = replace(SNAPSHOT, name="Overtaken", updated_at=NOW)
    assert await use_case.execute(command(old)) == "stale"
    # The same message twice, as a redelivery does.
    again = replace(SNAPSHOT, updated_at=LATER)
    assert await use_case.execute(command(again)) == "stale"

    [agent] = agents.agents.values()
    assert agent.name == "Front desk"


async def test_a_new_secret_keeps_the_old_one_valid_for_the_grace_period():
    use_case, agents, _ = make_use_case()
    await use_case.execute(command(secret="old-secret"))

    await use_case.execute(
        command(replace(SNAPSHOT, updated_at=LATER), secret="new-secret")
    )

    [agent] = agents.agents.values()
    assert agent.accepts_webhook_secret("new-secret", NOW)
    assert agent.accepts_webhook_secret("old-secret", NOW)


async def test_finds_the_agent_by_its_portal_id_when_the_assistant_changed():
    use_case, agents, _ = make_use_case()
    await use_case.execute(command())

    moved = replace(SNAPSHOT, vapi_assistant_id="asst-2", updated_at=LATER)
    await use_case.execute(command(moved))

    [agent] = agents.agents.values()
    assert agent.vapi_assistant_id == "asst-2"


async def test_routes_only_the_listed_numbers_and_releases_the_rest():
    use_case, agents, numbers = make_use_case()
    await use_case.execute(command(numbers=[route(MAIN)]))

    moved = replace(SNAPSHOT, updated_at=LATER)
    await use_case.execute(command(moved, numbers=[route(SECOND, "PN2")]))

    [agent] = agents.agents.values()
    by_number = {n.number: n for n in numbers.numbers.values()}
    assert by_number[MAIN].agent_id is None
    assert by_number[SECOND].agent_id == agent.id


async def test_takes_a_number_over_from_another_agent():
    other = Agent(name="Old owner", vapi_assistant_id="asst-9", created_at=NOW)
    taken = PhoneNumber(number=MAIN, agent_id=other.id, created_at=NOW)
    use_case, agents, numbers = make_use_case([other], [taken])

    await use_case.execute(command())

    new = next(a for a in agents.agents.values() if a.vapi_assistant_id == "asst-1")
    assert numbers.numbers[taken.id].agent_id == new.id
    assert numbers.numbers[taken.id].provider_sid == "PN1"
