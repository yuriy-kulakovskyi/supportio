"""The upsert path end to end, where `merge` semantics actually matter."""

from src.application.services.agent_service import AgentService
from src.application.services.phone_number_service import PhoneNumberService
from src.application.use_cases.register_agent import (
    RegisterAgentCommand,
    RegisterAgentUseCase,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.locks import PostgresAdvisoryLocks
from src.tests.fakes.clock import FixedClock

NUMBER = E164Number("+380671234567")
ACME = BusinessSlug("acme")


def command(**overrides) -> RegisterAgentCommand:
    fields = {
        "name": "Support Bot",
        "assistant_id": "asst-1",
        "number": NUMBER,
        "provider": "vapi",
    }
    return RegisterAgentCommand(**(fields | overrides))


async def test_rerun_updates_rows_and_keeps_untouched_columns(session):
    agents = SqlAlchemyAgentRepository(session)
    numbers = SqlAlchemyPhoneNumberRepository(session)
    clock = FixedClock()
    use_case = RegisterAgentUseCase(
        AgentService(agents, clock, PostgresAdvisoryLocks(session)),
        PhoneNumberService(numbers, clock),
    )
    first, _ = await use_case.execute(command(business_id=ACME, system_prompt="Hi"))
    first.voice = "alloy"
    await agents.save(first)

    second, number = await use_case.execute(command(name="Renamed"))

    loaded = await agents.get(first.id)
    assert second.id == first.id
    assert loaded is not None
    assert (loaded.name, loaded.business_id, loaded.system_prompt, loaded.voice) == (
        "Renamed",
        ACME,
        "Hi",
        "alloy",
    )
    assert await agents.get_by_vapi_assistant_id("asst-1") == loaded
    routed = await numbers.get_by_number(NUMBER)
    assert routed is not None
    assert routed.id == number.id
    assert routed.agent_id == first.id
    assert len(await agents.list_all()) == 1
