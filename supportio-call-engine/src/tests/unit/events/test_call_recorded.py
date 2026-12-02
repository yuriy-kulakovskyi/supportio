import uuid
from datetime import UTC, datetime

import pytest

from src.application.events import CallRecordedEventBuilder, EventBuilderRegistry
from src.domain.entities.agent import Agent
from src.domain.entities.call import Call
from src.domain.entities.outbox_message import EVENT_CALL_RECORDED
from src.domain.errors.outbox import UnknownMessageTypeError
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakeCallRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import agent_service, call_history_service

STARTED_AT = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
ENDED_AT = datetime(2026, 12, 1, 12, 2, 30, tzinfo=UTC)


def builder(agents: list[Agent], calls: list[Call]) -> CallRecordedEventBuilder:
    return CallRecordedEventBuilder(
        call_history_service(FakeCallRepository(calls)),
        agent_service(FakeAgentRepository(agents)),
    )


async def test_the_payload_is_built_from_the_stored_call_and_its_agent():
    agent = Agent(
        created_at=NOW,
        name="Bot",
        business_id=BusinessSlug("acme"),
        vapi_assistant_id="asst-1",
        external_id="node-agent-7",
    )
    call = Call(
        created_at=NOW,
        agent_id=agent.id,
        vapi_call_id="vapi-1",
        caller_number=E164Number("+380509998877"),
        transcript="User: the whole conversation",
        summary="Refund reissued.",
        started_at=STARTED_AT,
        ended_at=ENDED_AT,
    )

    payload = await builder([agent], [call]).build({"call_id": str(call.id)})

    assert payload == {
        "call_id": str(call.id),
        "vapi_call_id": "vapi-1",
        "agent_external_id": "node-agent-7",
        "vapi_assistant_id": "asst-1",
        "business_id": "acme",
        "caller_number": "+380509998877",
        "started_at": "2026-12-01T12:00:00+00:00",
        "ended_at": "2026-12-01T12:02:30+00:00",
        "duration_seconds": 150.0,
        "summary": "Refund reissued.",
    }


async def test_unknown_parts_of_a_call_are_null_not_missing():
    agent = Agent(created_at=NOW, name="Bot")
    call = Call(created_at=NOW, agent_id=agent.id, vapi_call_id="vapi-2")

    payload = await builder([agent], [call]).build({"call_id": str(call.id)})

    assert payload is not None
    for key in (
        "agent_external_id",
        "business_id",
        "caller_number",
        "started_at",
        "ended_at",
        "duration_seconds",
        "summary",
    ):
        assert payload[key] is None, key


async def test_a_call_that_no_longer_exists_builds_nothing():
    assert await builder([], []).build({"call_id": str(uuid.uuid4())}) is None


def test_the_registry_refuses_unknown_event_types():
    call_recorded = builder([], [])
    registry = EventBuilderRegistry([call_recorded])

    assert registry.get(EVENT_CALL_RECORDED) is call_recorded
    with pytest.raises(UnknownMessageTypeError):
        registry.get("call.exploded")
