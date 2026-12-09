"""The worker loop over fake units of work: real use cases, fake storage."""

import asyncio
import os
import signal
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta

import pytest

from src.application.events import CallRecordedEventBuilder
from src.application.use_cases import get_outbox_stats
from src.domain.entities.agent import Agent
from src.domain.entities.call import Call
from src.domain.entities.outbox_message import (
    EVENT_CALL_RECORDED,
    JOB_EXTRACT_BOTTLENECKS,
    JOB_LEARN_CALLER_PROFILE,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakeCallRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.outbox_world import OutboxWorld, StubJob
from src.tests.fakes.services import (
    agent_service,
    call_history_service,
    caller_profile_service,
    resolved_case_service,
)
from src.worker import runner
from src.worker.runner import STALE_WARNING_INTERVAL_SECONDS, Worker, WorkerUseCases


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runner.logger, "disabled", False)


def worker_for(world: OutboxWorld, **overrides) -> Worker:
    options = {"poll_seconds": 0.01, "metrics": world.metrics} | overrides
    return Worker(world.unit_of_work, **options)


def counted(world: OutboxWorld, message_type: str, result: str) -> float:
    return (
        world.metrics.registry.get_sample_value(
            "outbox_messages_total",
            {"kind": "job", "type": message_type, "result": result},
        )
        or 0.0
    )


async def test_a_job_is_run_and_marked_done():
    job = StubJob()
    world = OutboxWorld([job])
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS, call_id="c-1")

    handled = await worker_for(world).run_once()

    assert handled == 1
    assert job.runs == [{"call_id": "c-1"}]
    assert world.stored(message_id).status == STATUS_DONE
    assert counted(world, JOB_EXTRACT_BOTTLENECKS, "done") == 1
    assert (
        world.metrics.registry.get_sample_value(
            "outbox_processing_seconds_count",
            {"kind": "job", "type": JOB_EXTRACT_BOTTLENECKS},
        )
        == 1
    )


async def test_a_failing_job_backs_off_then_fails_after_max_attempts():
    world = OutboxWorld([StubJob(failing=True)], max_attempts=3)
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    worker = worker_for(world)

    assert await worker.run_once() == 1
    assert world.stored(message_id).status == STATUS_PENDING
    # Still backing off: not picked up again yet.
    world.clock.advance(timedelta(seconds=59))
    assert await worker.run_once() == 0

    world.clock.advance(timedelta(seconds=1))
    assert await worker.run_once() == 1
    world.clock.advance(timedelta(seconds=120))
    assert await worker.run_once() == 1

    stored = world.stored(message_id)
    assert (stored.status, stored.attempts, stored.last_error) == (
        STATUS_FAILED,
        3,
        "RuntimeError",
    )
    assert counted(world, JOB_EXTRACT_BOTTLENECKS, "retry") == 2
    assert counted(world, JOB_EXTRACT_BOTTLENECKS, "failed") == 1
    # Given up on: never picked up again by itself.
    world.clock.advance(timedelta(days=1))
    assert await worker.run_once() == 0


async def test_an_unknown_type_fails_and_is_counted_as_other():
    world = OutboxWorld([StubJob()])
    message_id = await world.add_job("call-+380509998877")

    await worker_for(world).run_once()

    assert world.stored(message_id).status == STATUS_FAILED
    assert world.stored(message_id).last_error == "unknown_type"
    assert counted(world, "other", "failed") == 1


async def test_one_failing_message_never_affects_the_others():
    world = OutboxWorld(
        [StubJob(failing=True), StubJob(JOB_LEARN_CALLER_PROFILE)], max_attempts=1
    )
    failing = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    fine = await world.add_job(JOB_LEARN_CALLER_PROFILE)

    await worker_for(world).run_once()

    assert world.stored(failing).status == STATUS_FAILED
    assert world.stored(fine).status == STATUS_DONE


async def test_an_event_goes_through_the_publisher():
    agent = Agent(
        created_at=NOW,
        name="Bot",
        vapi_assistant_id="asst-1",
        external_id="portal-agent-1",
        business_id=BusinessSlug("acme"),
    )
    call = Call(
        created_at=NOW,
        agent_id=agent.id,
        vapi_call_id="vapi-1",
        caller_number=E164Number("+380509998877"),
    )
    builder = CallRecordedEventBuilder(
        call_history_service(FakeCallRepository([call])),
        agent_service(FakeAgentRepository([agent])),
        caller_profile_service(),
        resolved_case_service(),
    )
    world = OutboxWorld(builders=[builder])
    message_id = await world.add_event(EVENT_CALL_RECORDED, call_id=str(call.id))

    await worker_for(world).run_once()

    [envelope] = world.publisher.published
    assert (envelope.event_id, envelope.type) == (message_id, EVENT_CALL_RECORDED)
    assert envelope.payload["vapi_call_id"] == "vapi-1"
    assert world.stored(message_id).status == STATUS_DONE


async def test_jobs_are_processed_before_events():
    order: list[str] = []

    async def remember() -> None:
        order.append("job")

    world = OutboxWorld([StubJob(on_run=remember)])
    await world.add_event("mystery.event")
    await world.add_job(JOB_EXTRACT_BOTTLENECKS)

    await worker_for(world).run_once()

    assert order == ["job"]
    assert world.publisher.published == []


async def test_sigterm_mid_batch_finishes_the_current_message_and_releases_the_rest():
    async def receive_sigterm() -> None:
        os.kill(os.getpid(), signal.SIGTERM)
        # Let the loop run the signal handler, as it would during a real job.
        await asyncio.sleep(0.05)

    job = StubJob(on_run=receive_sigterm)
    world = OutboxWorld([job])
    first, second, third = [
        await world.add_job(JOB_EXTRACT_BOTTLENECKS, n=n) for n in range(3)
    ]
    event = await world.add_event(EVENT_CALL_RECORDED)
    worker = worker_for(world)
    loop = asyncio.get_running_loop()
    loop.add_signal_handler(signal.SIGTERM, worker.stop)
    try:
        await asyncio.wait_for(worker.run(), timeout=5)
    finally:
        loop.remove_signal_handler(signal.SIGTERM)

    assert len(job.runs) == 1
    assert world.stored(first).status == STATUS_DONE
    for released in (second, third):
        stored = world.stored(released)
        # Back to pending straight away, its attempt not counted.
        assert (stored.status, stored.attempts, stored.locked_until) == (
            STATUS_PENDING,
            0,
            None,
        )
    # Never claimed: the worker stopped before turning to events.
    assert world.stored(event).status == STATUS_PENDING
    assert not any(
        m.status == STATUS_PROCESSING for m in world.repository.messages.values()
    )


async def test_stop_wakes_an_idle_worker_and_run_returns():
    world = OutboxWorld()
    worker = worker_for(world, poll_seconds=60)

    task = asyncio.create_task(worker.run())
    await asyncio.sleep(0.05)
    worker.stop()

    await asyncio.wait_for(task, timeout=1)


async def test_the_heartbeat_is_touched_on_every_loop():
    world = OutboxWorld()
    beats: list[int] = []
    worker: Worker

    def heartbeat() -> None:
        beats.append(1)
        if len(beats) == 3:
            worker.stop()

    worker = worker_for(world, heartbeat=heartbeat)
    await asyncio.wait_for(worker.run(), timeout=5)

    assert len(beats) == 3


async def test_a_failing_loop_is_logged_and_retried_without_a_heartbeat(caplog):
    world = OutboxWorld()
    calls = 0
    beats: list[int] = []
    worker: Worker

    @asynccontextmanager
    async def flaky_unit_of_work() -> AsyncIterator[WorkerUseCases]:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise ConnectionError("database is down")
        async with world.unit_of_work() as use_cases:
            yield use_cases

    def heartbeat() -> None:
        beats.append(1)
        worker.stop()

    worker = Worker(flaky_unit_of_work, poll_seconds=0.01, heartbeat=heartbeat)
    await asyncio.wait_for(worker.run(), timeout=5)

    assert beats == [1]
    assert any(r.getMessage().startswith("Worker loop failed") for r in caplog.records)


async def test_backlog_gauges_are_refreshed_and_staleness_warned_at_most_once_a_minute(
    caplog, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(get_outbox_stats.logger, "disabled", False)
    world = OutboxWorld([StubJob(failing=True)], max_attempts=1)
    await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    await world.add_event("call.recorded")
    world.clock.advance(timedelta(minutes=20))
    ticks = iter([0.0, 1.0, STALE_WARNING_INTERVAL_SECONDS + 1])
    worker = worker_for(world, stale_warning_seconds=600, monotonic=lambda: next(ticks))

    with caplog.at_level("WARNING"):
        # Measured before processing: both waiting; the job then fails, and
        # the event (no builder) fails as an unknown type.
        await worker.run_once()
        await worker.run_once()
        await worker.run_once()

    warnings = [r for r in caplog.records if "Outbox backlog" in r.getMessage()]
    assert len(warnings) == 1
    sample = world.metrics.registry.get_sample_value
    assert sample("outbox_pending") == 0
    assert sample("outbox_failed") == 2
    assert sample("outbox_oldest_pending_seconds") == 0
