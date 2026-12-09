import pytest

from src.application.use_cases.route_inbound_call import (
    UNAVAILABLE_MESSAGE,
    WITHHELD_NUMBER_MESSAGES,
    RouteInboundCallCommand,
    RouteInboundCallUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import agent_service, call_routing_service

DIALLED = "+12624042960"
CALLER = "+380509998877"


def setup(**agent_fields) -> tuple[RouteInboundCallUseCase, Agent]:
    fields = {
        "name": "Front desk",
        "vapi_assistant_id": "asst-1",
        "business_id": BusinessSlug("acme"),
        **agent_fields,
    }
    agent = Agent(created_at=NOW, **fields)
    number = PhoneNumber(number=E164Number(DIALLED), agent_id=agent.id, created_at=NOW)
    agents = FakeAgentRepository([agent])
    use_case = RouteInboundCallUseCase(
        call_routing_service(FakePhoneNumberRepository([number]), agents),
        agent_service(agents),
        RecordingLogContext(),
    )
    return use_case, agent


def command(dialled: str | None = DIALLED, caller: str | None = CALLER):
    return RouteInboundCallCommand(dialled_number=dialled, caller_number=caller)


async def test_a_caller_with_a_number_reaches_the_agents_assistant():
    use_case, _ = setup()

    decision = await use_case.execute(command())

    assert (decision.assistant_id, decision.refusal) == ("asst-1", None)


@pytest.mark.parametrize(
    "caller", [None, "", "anonymous", "Restricted", "+266696687", "+7378742833"]
)
async def test_a_withheld_number_is_refused_in_the_agents_language(caller):
    use_case, _ = setup(language="uk")

    decision = await use_case.execute(command(caller=caller))

    assert decision.assistant_id is None
    assert decision.refusal == WITHHELD_NUMBER_MESSAGES["uk"]


async def test_a_language_without_a_message_falls_back_to_english():
    use_case, _ = setup(language="pl")

    decision = await use_case.execute(command(caller=None))

    assert decision.refusal == WITHHELD_NUMBER_MESSAGES["en"]


@pytest.mark.parametrize(
    ("agent_fields", "dialled"),
    [
        ({}, "+12025550123"),
        ({}, None),
        ({"is_active": False}, DIALLED),
        ({"vapi_assistant_id": None}, DIALLED),
    ],
    ids=["unknown number", "no number", "inactive agent", "no assistant"],
)
async def test_a_number_no_agent_can_answer_is_refused(agent_fields, dialled):
    use_case, _ = setup(**agent_fields)

    decision = await use_case.execute(command(dialled=dialled))

    assert (decision.assistant_id, decision.refusal) == (None, UNAVAILABLE_MESSAGE)
