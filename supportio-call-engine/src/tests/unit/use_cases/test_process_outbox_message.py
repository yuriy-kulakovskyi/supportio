import logging
import uuid
from datetime import timedelta

import pytest

from src.application.jobs import ExtractBottlenecksJob
from src.application.use_cases import process_outbox_message
from src.domain.entities.outbox_message import (
    EVENT_CALL_RECORDED,
    JOB_EXTRACT_BOTTLENECKS,
    KIND_EVENT,
    RESULT_DEFERRED,
    RESULT_DONE,
    RESULT_FAILED,
    RESULT_RETRY,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
)
from src.domain.errors.outbox import INVALID_PAYLOAD, UNKNOWN_TYPE
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes.clock import NOW
from src.tests.fakes.event_publisher import RecordingEventPublisher
from src.tests.fakes.outbox_world import OutboxWorld, StubEventBuilder, StubJob
from src.tests.fakes.services import call_history_service, resolved_case_service

AGENT = uuid.uuid4()


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(process_outbox_message.logger, "disabled", False)


async def test_a_job_runs_inside_a_savepoint_and_is_marked_done(caplog):
    job = StubJob()
    world = OutboxWorld([job])
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS, call_id="c-1")
    message = await world.claim_one()

    with caplog.at_level(logging.INFO):
        outcome = await world.process_use_case().execute(message)

    assert outcome.result == RESULT_DONE
    assert job.runs == [{"call_id": "c-1"}]
    assert world.stored(message_id).status == STATUS_DONE
    assert world.stored(message_id).processed_at == NOW
    assert (world.transactions.opened, world.transactions.rolled_back) == (1, 0)
    assert f"Outbox job extract_bottlenecks {message_id} done: did the thing" in [
        r.getMessage() for r in caplog.records
    ]


async def test_a_failing_job_is_rolled_back_and_retried_with_backoff(caplog):
    world = OutboxWorld([StubJob(failing=True)])
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    message = await world.claim_one()

    with caplog.at_level(logging.ERROR):
        outcome = await world.process_use_case().execute(message)

    assert outcome.result == RESULT_RETRY
    stored = world.stored(message_id)
    assert stored.status == STATUS_PENDING
    assert stored.available_at == NOW + timedelta(seconds=60)
    # The class name only: the exception's text carries a phone number.
    assert stored.last_error == "RuntimeError"
    assert world.transactions.rolled_back == 1
    [record] = caplog.records
    assert record.exc_info is not None
    assert record.getMessage() == (
        f"Outbox job extract_bottlenecks {message_id} failed on attempt 1"
    )


async def test_the_last_failing_attempt_gives_up(caplog):
    world = OutboxWorld([StubJob(failing=True)], max_attempts=1)
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    message = await world.claim_one()

    with caplog.at_level(logging.ERROR):
        outcome = await world.process_use_case().execute(message)

    assert outcome.result == RESULT_FAILED
    assert world.stored(message_id).status == STATUS_FAILED
    assert world.stored(message_id).last_error == "RuntimeError"
    assert f"Outbox job extract_bottlenecks {message_id} gave up after 1 attempts" in [
        r.getMessage() for r in caplog.records
    ]


async def test_an_unknown_type_fails_at_once_without_a_retry():
    world = OutboxWorld([StubJob()])
    message_id = await world.add_job("mystery")
    message = await world.claim_one()

    outcome = await world.process_use_case().execute(message)

    assert outcome.result == RESULT_FAILED
    stored = world.stored(message_id)
    assert (stored.status, stored.last_error, stored.attempts) == (
        STATUS_FAILED,
        UNKNOWN_TYPE,
        1,
    )


async def test_a_malformed_payload_fails_at_once_without_a_retry():
    # A real job, which refuses a payload it can never act on.
    job = ExtractBottlenecksJob(call_history_service(), resolved_case_service())
    world = OutboxWorld([job])
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS, call_id="garbage")

    outcome = await world.process_use_case().execute(await world.claim_one())

    assert outcome.result == RESULT_FAILED
    assert world.stored(message_id).last_error == INVALID_PAYLOAD


async def test_an_event_is_built_and_published_in_its_envelope():
    world = OutboxWorld(builders=[StubEventBuilder(EVENT_CALL_RECORDED, {"x": 1})])
    message_id = await world.add_event(EVENT_CALL_RECORDED, call_id="c-1")
    world.clock.advance(timedelta(minutes=3))

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_DONE
    [envelope] = world.publisher.published
    assert envelope.to_dict() == {
        "event_id": str(message_id),
        "type": EVENT_CALL_RECORDED,
        "version": 1,
        # When the row was written, not when it was sent.
        "occurred_at": NOW.isoformat(),
        "payload": {"x": 1},
    }
    assert world.stored(message_id).status == STATUS_DONE


async def test_an_event_about_something_gone_is_done_and_never_sent():
    world = OutboxWorld(builders=[StubEventBuilder(EVENT_CALL_RECORDED, None)])
    message_id = await world.add_event(EVENT_CALL_RECORDED)

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_DONE
    assert world.publisher.published == []
    assert world.stored(message_id).status == STATUS_DONE


async def test_an_event_the_broker_refused_is_retried():
    world = OutboxWorld(
        builders=[StubEventBuilder(EVENT_CALL_RECORDED, {"x": 1})],
        publisher=RecordingEventPublisher(failing=True),
    )
    message_id = await world.add_event(EVENT_CALL_RECORDED)

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_RETRY
    assert world.stored(message_id).last_error == "ConnectionError"


async def test_binds_the_agent_and_business_of_the_message_into_the_log_context():
    world = OutboxWorld([StubJob()])
    await world.add_job(
        JOB_EXTRACT_BOTTLENECKS, agent_id=str(AGENT), business_id="acme"
    )

    await world.process_use_case().execute(await world.claim_one())

    assert world.log_context.agent_ids == [AGENT]
    assert world.log_context.business_ids == [BusinessSlug("acme")]


async def test_a_malformed_agent_or_business_is_not_bound_and_not_an_error():
    world = OutboxWorld([StubJob()])
    await world.add_job(JOB_EXTRACT_BOTTLENECKS, agent_id="x", business_id="!!")

    outcome = await world.process_use_case().execute(await world.claim_one())

    assert outcome.result == RESULT_DONE
    assert world.log_context.agent_ids == []
    assert world.log_context.business_ids == []


async def test_an_event_waits_for_the_jobs_of_its_call_without_using_an_attempt():
    world = OutboxWorld(
        [StubJob(failing=True)],
        [StubEventBuilder(EVENT_CALL_RECORDED, {"call_id": "c-1"})],
    )
    job_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS, dedupe_key="c-1")
    event_id = await world.add_event(EVENT_CALL_RECORDED, dedupe_key="c-1")
    # The job failed once and waits for its retry: still unfinished.
    await world.process_use_case().execute(await world.claim_one())

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_DEFERRED
    assert world.publisher.published == []
    event = world.stored(event_id)
    assert (event.status, event.attempts) == (STATUS_PENDING, 0)
    assert event.available_at == NOW + timedelta(seconds=30)
    assert world.stored(job_id).status == STATUS_PENDING


async def test_an_event_goes_out_once_its_jobs_failed_for_good():
    world = OutboxWorld(
        [StubJob(failing=True)],
        [StubEventBuilder(EVENT_CALL_RECORDED, {"call_id": "c-1"})],
        max_attempts=1,
    )
    await world.add_job(JOB_EXTRACT_BOTTLENECKS, dedupe_key="c-1")
    event_id = await world.add_event(EVENT_CALL_RECORDED, dedupe_key="c-1")
    await world.process_use_case().execute(await world.claim_one())

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_DONE
    assert [e.event_id for e in world.publisher.published] == [event_id]


async def test_jobs_of_another_call_do_not_hold_an_event_back():
    world = OutboxWorld(
        [StubJob()], [StubEventBuilder(EVENT_CALL_RECORDED, {"call_id": "c-1"})]
    )
    await world.add_job(JOB_EXTRACT_BOTTLENECKS, dedupe_key="c-2")
    await world.add_event(EVENT_CALL_RECORDED, dedupe_key="c-1")

    outcome = await world.process_use_case().execute(await world.claim_one(KIND_EVENT))

    assert outcome.result == RESULT_DONE
