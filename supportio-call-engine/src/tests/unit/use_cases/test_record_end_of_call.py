import json
import logging
import uuid
from datetime import UTC, datetime

import pytest

from src.application.use_cases import record_end_of_call
from src.application.use_cases.record_end_of_call import (
    STATUS_IGNORED,
    STATUS_RECORDED,
    RecordEndOfCallCommand,
    RecordEndOfCallUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeCallerProfileRepository,
    FakeCallRepository,
    FakeLLMProvider,
    FakePhoneNumberRepository,
    RecordingLogContext,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import (
    NO_NAME,
    call_history_service,
    call_routing_service,
    caller_profile_service,
    resolved_case_service,
)

DIALLED = "+380671234567"
CALLER = "+380509998877"
ACME = BusinessSlug("acme")
ENDED_AT = datetime(2026, 12, 1, 12, 5, tzinfo=UTC)
ONE_CASE = json.dumps(
    {"cases": [{"problem": "Refund is late", "resolution": "Reissued the refund"}]}
)


class ExplodingBottleneckRepository(FakeBottleneckRepository):
    """Fails the way a broken database would, after the call is saved."""

    async def replace_for_call(
        self, call_id: uuid.UUID, bottlenecks: list[Bottleneck]
    ) -> list[Bottleneck]:
        raise RuntimeError("database exploded")


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(record_end_of_call.logger, "disabled", False)


class World:
    """A routed agent and everything an end-of-call report touches."""

    def __init__(
        self,
        *,
        replies: tuple[str, ...] = (ONE_CASE,),
        business_id: BusinessSlug | None = ACME,
        agent_active: bool = True,
        bottlenecks: FakeBottleneckRepository | None = None,
        extraction_enabled: bool = True,
        names: tuple[str, ...] = (NO_NAME, NO_NAME),
        caller_profile_enabled: bool = True,
    ) -> None:
        self.agent = Agent(
            created_at=NOW, name="Bot", business_id=business_id, is_active=agent_active
        )
        agents = FakeAgentRepository([self.agent])
        numbers = FakePhoneNumberRepository(
            [
                PhoneNumber(
                    created_at=NOW, number=E164Number(DIALLED), agent_id=self.agent.id
                )
            ]
        )
        self.calls = FakeCallRepository()
        self.bottlenecks = bottlenecks or FakeBottleneckRepository()
        self.llm = FakeLLMProvider(list(replies))
        self.log_context = RecordingLogContext()
        self.profiles = FakeCallerProfileRepository()
        self.name_llm = FakeLLMProvider(list(names))
        self.use_case = RecordEndOfCallUseCase(
            call_routing_service(numbers, agents),
            call_history_service(self.calls),
            resolved_case_service(self.bottlenecks, self.llm),
            caller_profile_service(self.profiles, self.name_llm),
            extraction_enabled=extraction_enabled,
            caller_profile_enabled=caller_profile_enabled,
            log_context=self.log_context,
        )


def report(**overrides) -> RecordEndOfCallCommand:
    fields = {
        "vapi_call_id": "vapi-call-1",
        "dialled_number": DIALLED,
        "caller_number": CALLER,
        "transcript": "Caller's refund was late; agent reissued it.",
        "summary": "Refund reissued.",
        "ended_at": ENDED_AT,
    }
    return RecordEndOfCallCommand(**(fields | overrides))


@pytest.mark.parametrize(
    "overrides",
    [
        {"vapi_call_id": None},
        {"vapi_call_id": ""},
        {"dialled_number": None},
        {"dialled_number": "garbage"},
        {"dialled_number": "+380000000000"},
    ],
)
async def test_unusable_or_unroutable_report_is_ignored_and_stores_nothing(
    overrides,
):
    world = World()

    outcome = await world.use_case.execute(report(**overrides))

    assert outcome.status == STATUS_IGNORED
    assert outcome.call is None
    assert world.calls.calls == {}
    assert world.llm.prompts == []
    assert world.log_context.agent_ids == []


async def test_report_for_an_inactive_agent_is_ignored():
    world = World(agent_active=False)

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_IGNORED
    assert world.calls.calls == {}


async def test_unparseable_dialled_number_is_logged_masked(caplog):
    world = World()

    with caplog.at_level(logging.WARNING):
        await world.use_case.execute(report(dialled_number="+38067123456789000"))

    messages = [r.getMessage() for r in caplog.records]
    assert messages == ["Unparseable dialled number: +38067***9000"]


async def test_records_the_call_then_learns_from_it():
    world = World()

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    call = outcome.call
    assert call is not None
    assert world.calls.calls == {call.id: call}
    assert (call.agent_id, call.vapi_call_id) == (world.agent.id, "vapi-call-1")
    assert call.caller_number == E164Number(CALLER)
    assert call.summary == "Refund reissued."
    assert call.embedding is not None

    assert outcome.extraction_attempted
    assert outcome.extraction_error is None
    assert [b.problem for b in outcome.learned] == ["Refund is late"]
    learned = outcome.learned[0]
    # Provenance and scope come from the stored call and its agent's business.
    assert (learned.call_id, learned.agent_id, learned.business_id) == (
        call.id,
        world.agent.id,
        ACME,
    )
    assert learned.occurred_at == ENDED_AT
    assert world.llm.prompts[0][1] == "Refund reissued."


async def test_binds_the_agent_and_business_into_the_log_context():
    world = World()

    await world.use_case.execute(report())

    assert world.log_context.agent_ids == [world.agent.id]
    assert world.log_context.business_ids == [ACME]


async def test_an_agent_without_a_business_learns_in_its_own_scope():
    world = World(business_id=None)

    outcome = await world.use_case.execute(report())

    assert [b.business_id for b in outcome.learned] == [None]
    assert world.log_context.business_ids == []


async def test_extraction_disabled_records_the_call_and_never_calls_the_llm():
    world = World(replies=(), extraction_enabled=False)

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None
    assert outcome.call.id in world.calls.calls
    assert not outcome.extraction_attempted
    assert outcome.learned == ()
    assert world.llm.prompts == []
    # Business is only looked up for extraction.
    assert world.log_context.business_ids == []


async def test_failed_extraction_still_records_the_call(caplog):
    world = World(bottlenecks=ExplodingBottleneckRepository())

    with caplog.at_level(logging.ERROR):
        outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None
    assert world.calls.calls == {outcome.call.id: outcome.call}
    assert outcome.extraction_attempted
    assert outcome.extraction_error == "database exploded"
    assert outcome.learned == ()
    assert [r.getMessage() for r in caplog.records] == [
        f"Bottleneck extraction failed for call {outcome.call.id}"
    ]


async def test_a_failing_llm_still_records_the_call():
    # An empty reply queue makes the fake LLM raise, like a provider outage.
    world = World(replies=())

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None
    assert outcome.call.id in world.calls.calls
    assert outcome.extraction_error is not None


async def test_malformed_caller_number_is_stored_without_one(caplog):
    world = World()

    with caplog.at_level(logging.WARNING):
        outcome = await world.use_case.execute(report(caller_number="12"))

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None
    assert outcome.call.caller_number is None
    assert outcome.call.embedding is None
    assert "Unparseable caller number: **" in [r.getMessage() for r in caplog.records]


async def test_redelivered_report_updates_the_same_call_and_replaces_its_cases():
    world = World(replies=(ONE_CASE, ONE_CASE))

    first = await world.use_case.execute(report())
    second = await world.use_case.execute(report(summary="Refund reissued again."))

    assert first.call is not None and second.call is not None
    assert second.call.id == first.call.id
    assert len(world.calls.calls) == 1
    assert [b.problem for b in world.bottlenecks.bottlenecks] == ["Refund is late"]


async def test_logs_what_was_recorded_and_learned(caplog):
    world = World()

    with caplog.at_level(logging.INFO):
        outcome = await world.use_case.execute(report())

    assert outcome.call is not None
    assert [r.getMessage() for r in caplog.records] == [
        f"Recorded call {outcome.call.id} (recallable=True, ended=-)",
        f"Learned 1 resolved case(s) from call {outcome.call.id}",
    ]


async def test_learns_the_callers_name_from_the_transcript(caplog):
    world = World(names=('{"name": "Yuri"}',))

    with caplog.at_level(logging.INFO):
        outcome = await world.use_case.execute(
            report(transcript="User: Hi, I'm Yuri. AI: Hello Yuri.")
        )

    assert outcome.caller_profile_updated
    assert outcome.call is not None
    [profile] = world.profiles.profiles.values()
    assert (profile.agent_id, profile.caller_number, profile.name) == (
        world.agent.id,
        E164Number(CALLER),
        "Yuri",
    )
    assert profile.created_at == NOW
    # Read from the transcript, not the summary, which drops names.
    assert world.name_llm.prompts[0][1] == "User: Hi, I'm Yuri. AI: Hello Yuri."
    messages = [r.getMessage() for r in caplog.records]
    assert f"Updated the caller profile from call {outcome.call.id}" in messages
    assert not any("Yuri" in m for m in messages)


async def test_a_call_without_a_name_keeps_the_name_on_file():
    world = World(replies=(ONE_CASE, ONE_CASE), names=('{"name": "Yuri"}', NO_NAME))
    await world.use_case.execute(report())

    outcome = await world.use_case.execute(report(vapi_call_id="vapi-call-2"))

    assert not outcome.caller_profile_updated
    assert [p.name for p in world.profiles.profiles.values()] == ["Yuri"]


async def test_an_anonymous_caller_gets_no_profile_and_no_llm_call():
    world = World(names=())

    outcome = await world.use_case.execute(report(caller_number=None))

    assert outcome.status == STATUS_RECORDED
    assert world.profiles.profiles == {}
    assert world.name_llm.prompts == []


async def test_a_failing_profile_step_still_records_the_call(caplog):
    # An empty reply queue makes the fake LLM raise, like a provider outage.
    world = World(names=())

    with caplog.at_level(logging.ERROR):
        outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None and outcome.call.id in world.calls.calls
    assert [b.problem for b in outcome.learned] == ["Refund is late"]
    assert not outcome.caller_profile_updated
    assert [r.getMessage() for r in caplog.records] == [
        f"Caller profile learning failed for call {outcome.call.id}"
    ]


async def test_profile_learning_can_be_switched_off():
    world = World(names=(), caller_profile_enabled=False)

    await world.use_case.execute(report())

    assert world.name_llm.prompts == []


@pytest.mark.parametrize(
    ("reason", "logged"),
    [
        ("silence-timed-out", "silence-timed-out"),
        ("pipeline-error-openai-llm-failed", "pipeline-error-openai-llm-failed"),
        ("Caller +380509998877 hung up", "unrecognised"),
    ],
)
async def test_logs_why_the_call_ended_without_trusting_free_text(
    reason, logged, caplog
):
    world = World()

    with caplog.at_level(logging.INFO):
        outcome = await world.use_case.execute(report(ended_reason=reason))

    assert outcome.call is not None
    assert f"Recorded call {outcome.call.id} (recallable=True, ended={logged})" in [
        r.getMessage() for r in caplog.records
    ]
