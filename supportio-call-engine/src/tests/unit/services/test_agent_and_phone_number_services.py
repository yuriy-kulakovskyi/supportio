import uuid
from datetime import timedelta

from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.services import agent_service, phone_number_service

NUMBER = E164Number("+380671234567")
ACME = BusinessSlug("acme")


async def test_register_creates_a_new_agent_stamped_by_the_clock():
    agents = FakeAgentRepository()

    agent = await agent_service(agents, FixedClock(NOW)).register(
        name="Bot", assistant_id="asst-1", system_prompt=None, business_id=ACME
    )

    assert (agent.name, agent.vapi_assistant_id, agent.system_prompt) == (
        "Bot",
        "asst-1",
        "",
    )
    assert agent.business_id == ACME
    assert agent.created_at == NOW
    assert await agent_service(agents).find_by_assistant_id("asst-1") == agent


async def test_register_updates_an_existing_agent_and_keeps_its_created_at():
    existing = Agent(
        created_at=NOW, name="Old", vapi_assistant_id="asst-1", business_id=ACME
    )
    clock = FixedClock(NOW + timedelta(days=1))

    agent = await agent_service(FakeAgentRepository([existing]), clock).register(
        name="New", assistant_id="asst-1", system_prompt=None, business_id=None
    )

    assert (agent.id, agent.name, agent.business_id) == (existing.id, "New", ACME)
    assert agent.created_at == NOW


async def test_assign_creates_a_new_number_stamped_by_the_clock():
    agent_id = uuid.uuid4()
    numbers = FakePhoneNumberRepository()

    number = await phone_number_service(numbers, FixedClock(NOW)).assign(
        NUMBER, provider="vapi", agent_id=agent_id
    )

    assert (number.number, number.provider, number.agent_id) == (
        NUMBER,
        "vapi",
        agent_id,
    )
    assert number.created_at == NOW
    assert await phone_number_service(numbers).find_by_number(NUMBER) == number


async def test_assign_reroutes_an_existing_number_and_keeps_its_own_fields():
    existing = PhoneNumber(
        created_at=NOW, number=NUMBER, provider_sid="PN1", label="Main"
    )
    agent_id = uuid.uuid4()
    clock = FixedClock(NOW + timedelta(days=1))

    number = await phone_number_service(
        FakePhoneNumberRepository([existing]), clock
    ).assign(NUMBER, provider="vapi", agent_id=agent_id)

    assert (number.id, number.agent_id, number.provider) == (
        existing.id,
        agent_id,
        "vapi",
    )
    assert (number.provider_sid, number.label, number.created_at) == (
        "PN1",
        "Main",
        NOW,
    )
