"""What the outbox CLI does, through its use cases."""

import logging
import uuid
from datetime import timedelta

import pytest

from src.application.services.outbox_service import (
    RETRY_NOT_FOUND,
    RETRY_NOT_RETRYABLE,
    RETRY_QUEUED,
)
from src.application.use_cases import get_outbox_stats, retry_outbox_message
from src.application.use_cases.get_outbox_stats import (
    GetOutboxStatsQuery,
    GetOutboxStatsUseCase,
)
from src.application.use_cases.list_outbox_messages import (
    ListOutboxMessagesQuery,
    ListOutboxMessagesUseCase,
    UnknownStatusError,
)
from src.application.use_cases.retry_outbox_message import (
    RetryOutboxMessageCommand,
    RetryOutboxMessageUseCase,
)
from src.domain.entities.outbox_message import (
    JOB_EXTRACT_BOTTLENECKS,
    STATUS_FAILED,
    STATUS_PENDING,
)
from src.tests.fakes.outbox_world import OutboxWorld, StubJob


@pytest.fixture(autouse=True)
def _loggers_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists.
    monkeypatch.setattr(get_outbox_stats.logger, "disabled", False)
    monkeypatch.setattr(retry_outbox_message.logger, "disabled", False)


async def failed_message(world: OutboxWorld) -> uuid.UUID:
    message_id = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    await world.process_use_case().execute(await world.claim_one())
    assert world.stored(message_id).status == STATUS_FAILED
    return message_id


async def test_list_filters_by_status_newest_first():
    world = OutboxWorld([StubJob(failing=True)], max_attempts=1)
    failed = await failed_message(world)
    world.clock.advance(timedelta(seconds=1))
    pending = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    use_case = ListOutboxMessagesUseCase(world.outbox)

    everything = await use_case.execute(ListOutboxMessagesQuery())
    only_failed = await use_case.execute(ListOutboxMessagesQuery(status=STATUS_FAILED))

    assert [m.id for m in everything] == [pending, failed]
    assert [m.id for m in only_failed] == [failed]


async def test_list_refuses_a_status_that_does_not_exist():
    with pytest.raises(UnknownStatusError):
        await ListOutboxMessagesUseCase(OutboxWorld().outbox).execute(
            ListOutboxMessagesQuery(status="stuck")
        )


async def test_retry_requeues_a_failed_message_with_fresh_attempts(caplog):
    world = OutboxWorld([StubJob(failing=True)], max_attempts=1)
    message_id = await failed_message(world)
    world.clock.advance(timedelta(hours=1))
    caplog.clear()

    with caplog.at_level(logging.INFO):
        request = await RetryOutboxMessageUseCase(world.outbox).execute(
            RetryOutboxMessageCommand(message_id)
        )

    assert request.result == RETRY_QUEUED
    stored = world.stored(message_id)
    assert (stored.status, stored.attempts, stored.last_error) == (
        STATUS_PENDING,
        0,
        None,
    )
    assert stored.available_at == world.clock.now()
    assert [r.getMessage() for r in caplog.records] == [
        f"Outbox job extract_bottlenecks {message_id} re-queued by an operator "
        "(was failed)"
    ]
    # And the worker picks it up again.
    assert (await world.claim_one()).id == message_id


async def test_retry_reports_a_missing_or_done_message():
    world = OutboxWorld([StubJob()])
    done = await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    await world.process_use_case().execute(await world.claim_one())
    use_case = RetryOutboxMessageUseCase(world.outbox)

    missing = await use_case.execute(RetryOutboxMessageCommand(uuid.uuid4()))
    finished = await use_case.execute(RetryOutboxMessageCommand(done))

    assert missing.result == RETRY_NOT_FOUND
    assert finished.result == RETRY_NOT_RETRYABLE


async def test_stats_warn_only_past_the_threshold_and_only_when_asked(caplog):
    world = OutboxWorld()
    await world.add_job(JOB_EXTRACT_BOTTLENECKS)
    world.clock.advance(timedelta(minutes=11))
    use_case = GetOutboxStatsUseCase(world.outbox)

    with caplog.at_level(logging.WARNING):
        quiet = await use_case.execute(GetOutboxStatsQuery())
        under = await use_case.execute(GetOutboxStatsQuery(warn_after_seconds=3600))
        warned = await use_case.execute(GetOutboxStatsQuery(warn_after_seconds=600))

    assert quiet == under == warned
    assert (warned.pending, warned.oldest_pending_seconds) == (1, 660)
    assert [r.getMessage() for r in caplog.records] == [
        "Outbox backlog: the oldest of 1 pending message(s) has waited 660 s "
        "(threshold 600 s)"
    ]
