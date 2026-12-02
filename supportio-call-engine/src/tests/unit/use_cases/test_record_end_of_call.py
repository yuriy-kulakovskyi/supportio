import logging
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
from src.domain.entities.outbox_message import (
    EVENT_CALL_RECORDED,
    JOB_EXTRACT_BOTTLENECKS,
    JOB_LEARN_CALLER_PROFILE,
    KIND_EVENT,
    KIND_JOB,
    STATUS_DONE,
    STATUS_PENDING,
)
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeCallRepository,
    FakeOutboxRepository,
    FakePhoneNumberRepository,
    RecordingLogContext,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import (
    call_history_service,
    call_routing_service,
    outbox_service,
)

DIALLED = "+380671234567"
CALLER = "+380509998877"
ACME = BusinessSlug("acme")
ENDED_AT = datetime(2026, 12, 1, 12, 5, tzinfo=UTC)
TRANSCRIPT = "Caller's refund was late; agent reissued it."
ALL_FOLLOW_UP = (JOB_EXTRACT_BOTTLENECKS, JOB_LEARN_CALLER_PROFILE, EVENT_CALL_RECORDED)


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(record_end_of_call.logger, "disabled", False)


class World:
    """A routed agent and everything an end-of-call report touches.

    There is no LLM here at all: the report must be recorded without one.
    """

    def __init__(
        self,
        *,
        business_id: BusinessSlug | None = ACME,
        agent_active: bool = True,
        extraction_enabled: bool = True,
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
        self.outbox = FakeOutboxRepository()
        self.log_context = RecordingLogContext()
        self.use_case = RecordEndOfCallUseCase(
            call_routing_service(numbers, agents),
            call_history_service(self.calls),
            outbox_service(self.outbox),
            extraction_enabled=extraction_enabled,
            caller_profile_enabled=caller_profile_enabled,
            log_context=self.log_context,
        )

    def outbox_types(self) -> list[str]:
        return sorted(m.type for m in self.outbox.all())

    def message(self, message_type: str):
        [message] = [m for m in self.outbox.all() if m.type == message_type]
        return message


def report(**overrides) -> RecordEndOfCallCommand:
    fields = {
        "vapi_call_id": "vapi-call-1",
        "dialled_number": DIALLED,
        "caller_number": CALLER,
        "transcript": TRANSCRIPT,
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
    assert outcome.queued == ()
    assert world.calls.calls == {}
    assert world.outbox.all() == []
    assert world.log_context.agent_ids == []


async def test_report_for_an_inactive_agent_is_ignored():
    world = World(agent_active=False)

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_IGNORED
    assert world.calls.calls == {}
    assert world.outbox.all() == []


async def test_unparseable_dialled_number_is_logged_masked(caplog):
    world = World()

    with caplog.at_level(logging.WARNING):
        await world.use_case.execute(report(dialled_number="+38067123456789000"))

    messages = [r.getMessage() for r in caplog.records]
    assert messages == ["Unparseable dialled number: +38067***9000"]


async def test_records_one_call_plus_the_extraction_job_and_the_event():
    world = World(caller_profile_enabled=False)

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    call = outcome.call
    assert call is not None
    assert world.calls.calls == {call.id: call}
    assert (call.agent_id, call.vapi_call_id) == (world.agent.id, "vapi-call-1")
    assert call.caller_number == E164Number(CALLER)
    assert call.embedding is not None

    assert world.outbox_types() == sorted(
        [JOB_EXTRACT_BOTTLENECKS, EVENT_CALL_RECORDED]
    )
    assert outcome.queued == (JOB_EXTRACT_BOTTLENECKS, EVENT_CALL_RECORDED)


async def test_queued_rows_carry_ids_only_never_what_was_said():
    world = World()

    outcome = await world.use_case.execute(report())

    assert outcome.call is not None
    call_id, agent_id = str(outcome.call.id), str(world.agent.id)
    extract = world.message(JOB_EXTRACT_BOTTLENECKS)
    profile = world.message(JOB_LEARN_CALLER_PROFILE)
    event = world.message(EVENT_CALL_RECORDED)

    assert (extract.kind, profile.kind, event.kind) == (KIND_JOB, KIND_JOB, KIND_EVENT)
    assert extract.payload == {
        "call_id": call_id,
        "agent_id": agent_id,
        "business_id": "acme",
    }
    assert profile.payload == {"call_id": call_id, "agent_id": agent_id}
    assert event.payload == {"call_id": call_id}
    for message in (extract, profile, event):
        assert message.dedupe_key == call_id
        assert message.status == STATUS_PENDING
        assert (message.created_at, message.available_at) == (NOW, NOW)
        assert TRANSCRIPT not in str(message.payload)
        assert CALLER not in str(message.payload)


async def test_binds_the_agent_and_business_into_the_log_context():
    world = World()

    await world.use_case.execute(report())

    assert world.log_context.agent_ids == [world.agent.id]
    assert world.log_context.business_ids == [ACME]


async def test_an_agent_without_a_business_queues_extraction_in_its_own_scope():
    world = World(business_id=None)

    await world.use_case.execute(report())

    assert world.message(JOB_EXTRACT_BOTTLENECKS).payload["business_id"] is None
    assert world.log_context.business_ids == []


async def test_extraction_disabled_queues_no_extraction_job():
    world = World(extraction_enabled=False)

    outcome = await world.use_case.execute(report())

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None and outcome.call.id in world.calls.calls
    assert JOB_EXTRACT_BOTTLENECKS not in world.outbox_types()
    assert EVENT_CALL_RECORDED in world.outbox_types()
    # The business is only looked up for extraction.
    assert world.log_context.business_ids == []


async def test_profile_learning_disabled_queues_no_profile_job():
    world = World(caller_profile_enabled=False)

    await world.use_case.execute(report())

    assert JOB_LEARN_CALLER_PROFILE not in world.outbox_types()


@pytest.mark.parametrize("caller", [None, "12"])
async def test_a_caller_without_a_usable_number_gets_no_profile_job(caller, caplog):
    world = World()

    with caplog.at_level(logging.WARNING):
        outcome = await world.use_case.execute(report(caller_number=caller))

    assert outcome.status == STATUS_RECORDED
    assert outcome.call is not None
    assert outcome.call.caller_number is None
    assert outcome.call.embedding is None
    assert world.outbox_types() == sorted(
        [JOB_EXTRACT_BOTTLENECKS, EVENT_CALL_RECORDED]
    )
    if caller == "12":
        messages = [r.getMessage() for r in caplog.records]
        assert "Unparseable caller number: **" in messages


async def test_a_redelivered_report_updates_the_call_and_queues_nothing_twice():
    world = World()

    first = await world.use_case.execute(report())
    second = await world.use_case.execute(report(summary="Refund reissued again."))

    assert first.call is not None and second.call is not None
    assert second.call.id == first.call.id
    assert len(world.calls.calls) == 1
    assert sorted(world.outbox_types()) == sorted(ALL_FOLLOW_UP)
    assert second.queued == ()


async def test_a_redelivery_after_the_work_ran_queues_it_again():
    world = World()
    await world.use_case.execute(report())
    for message in world.outbox.messages.values():
        message.status = STATUS_DONE

    second = await world.use_case.execute(report(summary="Refund reissued again."))

    assert second.queued == ALL_FOLLOW_UP
    assert len(world.outbox.all()) == 2 * len(ALL_FOLLOW_UP)


async def test_logs_what_was_recorded_and_queued(caplog):
    world = World()

    with caplog.at_level(logging.INFO):
        outcome = await world.use_case.execute(report())

    assert outcome.call is not None
    assert [r.getMessage() for r in caplog.records] == [
        f"Recorded call {outcome.call.id} (recallable=True, ended=-)",
        f"Queued extract_bottlenecks, learn_caller_profile, call.recorded "
        f"for call {outcome.call.id}",
    ]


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
