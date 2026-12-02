from datetime import timedelta

from src.application.use_cases.register_agent import (
    RegisterAgentCommand,
    RegisterAgentUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.domain.value_objects.webhook_secret import hash_secret
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.locks import FakeLocks
from src.tests.fakes.services import agent_service, phone_number_service

NUMBER = E164Number("+380671234567")
ACME = BusinessSlug("acme")


def make_use_case(
    agents: list[Agent] | None = None,
    numbers: list[PhoneNumber] | None = None,
    clock: FixedClock | None = None,
    locks: FakeLocks | None = None,
) -> tuple[RegisterAgentUseCase, FakeAgentRepository, FakePhoneNumberRepository]:
    clock = clock or FixedClock()
    agent_repo = FakeAgentRepository(agents)
    number_repo = FakePhoneNumberRepository(numbers)
    use_case = RegisterAgentUseCase(
        agent_service(agent_repo, clock, locks),
        phone_number_service(number_repo, clock),
    )
    return use_case, agent_repo, number_repo


def command(**overrides) -> RegisterAgentCommand:
    fields = {
        "name": "Support Bot",
        "assistant_id": "asst-1",
        "number": NUMBER,
        "provider": "vapi",
    }
    return RegisterAgentCommand(**(fields | overrides))


async def test_creates_agent_and_routes_the_number_to_it():
    use_case, agents, numbers = make_use_case()

    agent, phone_number = await use_case.execute(
        command(system_prompt="Be nice.", business_id=ACME)
    )

    assert agent.name == "Support Bot"
    assert agent.vapi_assistant_id == "asst-1"
    assert agent.system_prompt == "Be nice."
    assert agent.business_id == ACME
    assert phone_number.number == NUMBER
    assert phone_number.agent_id == agent.id
    assert list(agents.agents) == [agent.id]
    assert list(numbers.numbers) == [phone_number.id]


async def test_rerun_updates_the_same_agent_instead_of_duplicating():
    use_case, agents, numbers = make_use_case()
    first, first_number = await use_case.execute(command())

    second, second_number = await use_case.execute(command(name="Renamed Bot"))

    assert second.id == first.id
    assert second.name == "Renamed Bot"
    assert second_number.id == first_number.id
    assert len(agents.agents) == 1
    assert len(numbers.numbers) == 1


async def test_omitted_prompt_and_business_keep_their_existing_values():
    existing = Agent(
        created_at=NOW,
        name="Old",
        vapi_assistant_id="asst-1",
        system_prompt="Keep me",
        business_id=ACME,
    )
    use_case, _, _ = make_use_case(agents=[existing])

    agent, _ = await use_case.execute(command(system_prompt=None, business_id=None))

    assert agent.system_prompt == "Keep me"
    assert agent.business_id == ACME


async def test_fields_outside_the_command_are_preserved():
    existing = Agent(
        created_at=NOW,
        name="Old",
        vapi_assistant_id="asst-1",
        voice="alloy",
        language="uk",
        max_call_duration=1200,
        is_active=False,
    )
    use_case, _, _ = make_use_case(agents=[existing])

    agent, _ = await use_case.execute(command())

    assert (agent.voice, agent.language, agent.max_call_duration, agent.is_active) == (
        "alloy",
        "uk",
        1200,
        False,
    )


async def test_existing_number_keeps_its_own_settings_when_reassigned():
    existing_number = PhoneNumber(
        created_at=NOW,
        number=NUMBER,
        provider="twilio",
        provider_sid="PN123",
        label="Main line",
        is_active=False,
    )
    use_case, _, _ = make_use_case(numbers=[existing_number])

    agent, phone_number = await use_case.execute(command(provider="vapi"))

    assert phone_number.id == existing_number.id
    assert phone_number.agent_id == agent.id
    assert phone_number.provider == "vapi"
    assert (phone_number.provider_sid, phone_number.label, phone_number.is_active) == (
        "PN123",
        "Main line",
        False,
    )


async def test_new_agent_and_number_are_stamped_by_the_clock():
    use_case, _, _ = make_use_case(clock=FixedClock(NOW))

    agent, phone_number = await use_case.execute(command())

    assert agent.created_at == NOW
    assert phone_number.created_at == NOW


async def test_rerun_keeps_the_original_created_at():
    clock = FixedClock(NOW)
    use_case, _, _ = make_use_case(clock=clock)
    await use_case.execute(command())
    clock.advance(timedelta(days=1))

    agent, phone_number = await use_case.execute(command(name="Renamed Bot"))

    assert agent.created_at == NOW
    assert phone_number.created_at == NOW


async def test_registration_holds_the_lock_on_the_assistant_and_the_number():
    locks = FakeLocks()
    use_case, _, _ = make_use_case(locks=locks)

    await use_case.execute(command())

    assert locks.held == [("agent:asst-1", f"phone-number:{NUMBER}")]


async def test_sets_the_external_id_and_the_first_secret():
    use_case, _, _ = make_use_case()

    agent, _ = await use_case.execute(
        command(external_id="node-1", webhook_secret="first")
    )

    assert agent.external_id == "node-1"
    assert agent.webhook_secret_hash == hash_secret("first")
    assert agent.previous_webhook_secret_hash is None
    assert agent.accepts_webhook_secret("first", NOW)


async def test_a_new_secret_rotates_and_the_old_one_stays_in_grace():
    clock = FixedClock(NOW)
    use_case, _, _ = make_use_case(clock=clock)
    await use_case.execute(command(webhook_secret="first"))
    clock.advance(timedelta(days=1))

    agent, _ = await use_case.execute(command(webhook_secret="second"))

    assert agent.webhook_secret_hash == hash_secret("second")
    assert agent.previous_webhook_secret_hash == hash_secret("first")
    assert agent.previous_secret_valid_until == clock.now() + timedelta(hours=1)


async def test_omitted_external_id_and_secret_are_left_unchanged():
    use_case, _, _ = make_use_case()
    await use_case.execute(command(external_id="node-1", webhook_secret="first"))

    agent, _ = await use_case.execute(command(name="Renamed Bot"))

    assert agent.external_id == "node-1"
    assert agent.webhook_secret_hash == hash_secret("first")
    assert agent.previous_webhook_secret_hash is None


def test_the_secret_never_shows_in_the_command_repr():
    assert "first" not in repr(command(webhook_secret="first"))
