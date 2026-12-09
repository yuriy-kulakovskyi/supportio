import uuid
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from src.application.events import CallRecordedEventBuilder, EventBuilderRegistry
from src.application.events.call_recorded import TRANSCRIPT_MAX_BYTES
from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.call import Call
from src.domain.entities.caller_profile import CallerProfile
from src.domain.entities.outbox_message import EVENT_CALL_RECORDED
from src.domain.errors.outbox import UnknownMessageTypeError
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeCallerProfileRepository,
    FakeCallRepository,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import (
    agent_service,
    call_history_service,
    caller_profile_service,
    resolved_case_service,
)

STARTED_AT = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
ENDED_AT = datetime(2026, 12, 1, 12, 2, 30, tzinfo=UTC)
CALLER = E164Number("+380509998877")

AGENT = Agent(
    created_at=NOW,
    name="Bot",
    business_id=BusinessSlug("acme"),
    vapi_assistant_id="asst-1",
    external_id="node-agent-7",
)
CALL = Call(
    created_at=NOW,
    agent_id=AGENT.id,
    vapi_call_id="vapi-1",
    caller_number=CALLER,
    transcript="User: the whole conversation",
    summary="Refund reissued.",
    started_at=STARTED_AT,
    ended_at=ENDED_AT,
)


def builder(
    agent: Agent = AGENT,
    call: Call = CALL,
    profiles: list[CallerProfile] | None = None,
    cases: list[Bottleneck] | None = None,
) -> CallRecordedEventBuilder:
    return CallRecordedEventBuilder(
        call_history_service(FakeCallRepository([call])),
        agent_service(FakeAgentRepository([agent])),
        caller_profile_service(FakeCallerProfileRepository(profiles or [])),
        resolved_case_service(FakeBottleneckRepository(cases or [])),
    )


def learned(call_id: uuid.UUID, problem: str) -> Bottleneck:
    return Bottleneck(
        created_at=NOW,
        agent_id=AGENT.id,
        business_id=AGENT.business_id,
        call_id=call_id,
        problem=problem,
        resolution="Reissued it.",
        embedding=embedding_at(0.9),
    )


async def build(b: CallRecordedEventBuilder, call: Call = CALL):
    return await b.build({"call_id": str(call.id)})


async def test_the_payload_is_the_contract():
    profile = CallerProfile(
        agent_id=AGENT.id, caller_number=CALLER, name="Olena", created_at=NOW
    )
    case = learned(CALL.id, "Refund never arrived.")
    other_call = learned(uuid.uuid4(), "Another call's case.")

    payload = await build(builder(profiles=[profile], cases=[case, other_call]))

    assert payload == {
        "call_id": str(CALL.id),
        "vapi_call_id": "vapi-1",
        "agent_external_id": "node-agent-7",
        "vapi_assistant_id": "asst-1",
        "business_id": "acme",
        "caller": {"number": "+380509998877", "name": "Olena"},
        "started_at": "2026-12-01T12:00:00+00:00",
        "ended_at": "2026-12-01T12:02:30+00:00",
        "duration_seconds": 150.0,
        "summary": "Refund reissued.",
        "transcript": "User: the whole conversation",
        "transcript_truncated": False,
        "transcript_s3_key": None,
        "resolved_cases": [
            {
                "id": str(case.id),
                "problem": "Refund never arrived.",
                "resolution": "Reissued it.",
            }
        ],
    }


async def test_unknown_parts_are_null_and_no_cases_is_an_empty_list():
    call = Call(
        created_at=NOW, agent_id=AGENT.id, vapi_call_id="vapi-2", caller_number=CALLER
    )

    payload = await build(builder(call=call), call)

    assert payload is not None
    for key in ("started_at", "ended_at", "duration_seconds", "summary", "transcript"):
        assert payload[key] is None, key
    assert payload["caller"] == {"number": "+380509998877", "name": None}
    assert payload["transcript_truncated"] is False
    assert payload["resolved_cases"] == []


async def test_a_long_transcript_is_cut_at_a_character_boundary():
    # Two bytes a letter, and an odd limit would split one.
    call = replace(CALL, transcript="ї" * TRANSCRIPT_MAX_BYTES)

    payload = await build(builder(call=call), call)

    assert payload is not None
    assert payload["transcript_truncated"] is True
    assert payload["transcript"] == "ї" * (TRANSCRIPT_MAX_BYTES // 2)
    assert len(payload["transcript"].encode()) <= TRANSCRIPT_MAX_BYTES


@pytest.mark.parametrize(
    ("agent", "call"),
    [
        (AGENT, replace(CALL, caller_number=None)),
        (replace(AGENT, external_id=None), CALL),
        (replace(AGENT, business_id=None), CALL),
    ],
    ids=["withheld number", "agent the portal did not create", "no business"],
)
async def test_nothing_is_sent_that_the_portal_would_refuse(agent: Agent, call: Call):
    assert await build(builder(agent=agent, call=call), call) is None


async def test_a_call_that_no_longer_exists_builds_nothing():
    assert await builder().build({"call_id": str(uuid.uuid4())}) is None


def test_the_registry_refuses_unknown_event_types():
    call_recorded = builder()
    registry = EventBuilderRegistry([call_recorded])

    assert registry.get(EVENT_CALL_RECORDED) is call_recorded
    with pytest.raises(UnknownMessageTypeError):
        registry.get("call.exploded")
