import uuid
from datetime import timedelta

from src.application.services.outbox_service import (
    RETRY_NOT_FOUND,
    RETRY_NOT_RETRYABLE,
    RETRY_QUEUED,
)
from src.domain.entities.outbox_message import (
    KIND_EVENT,
    KIND_JOB,
    RESULT_FAILED,
    RESULT_RETRY,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
)
from src.tests.fakes import FakeOutboxRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.services import outbox_service

CALL = str(uuid.uuid4())


async def test_a_pending_duplicate_is_not_queued_twice_but_other_types_are():
    repository = FakeOutboxRepository()
    outbox = outbox_service(repository)

    assert await outbox.enqueue_job("extract_bottlenecks", {}, dedupe_key=CALL)
    assert not await outbox.enqueue_job("extract_bottlenecks", {}, dedupe_key=CALL)
    assert await outbox.enqueue_event("call.recorded", {}, dedupe_key=CALL)
    # No key: never deduplicated.
    assert await outbox.enqueue_job("extract_bottlenecks", {}, dedupe_key=None)

    assert sorted((m.kind, m.type) for m in repository.all()) == [
        (KIND_EVENT, "call.recorded"),
        (KIND_JOB, "extract_bottlenecks"),
        (KIND_JOB, "extract_bottlenecks"),
    ]


async def test_queued_messages_are_stamped_from_the_clock():
    repository = FakeOutboxRepository()

    await outbox_service(repository).enqueue_job("x", {}, dedupe_key=None)

    [message] = repository.all()
    assert (message.created_at, message.available_at) == (NOW, NOW)
    assert (message.status, message.attempts) == (STATUS_PENDING, 0)


async def test_a_claim_takes_only_its_kind_and_counts_the_attempt():
    repository = FakeOutboxRepository()
    outbox = outbox_service(repository)
    await outbox.enqueue_job("x", {}, dedupe_key=None)
    await outbox.enqueue_event("y", {}, dedupe_key=None)

    [claimed] = await outbox.claim(KIND_JOB, 10)

    assert (claimed.type, claimed.status, claimed.attempts) == (
        "x",
        STATUS_PROCESSING,
        1,
    )
    assert claimed.locked_until == NOW + timedelta(minutes=5)
    assert await outbox.claim(KIND_JOB, 10) == []


async def test_failures_back_off_then_give_up_after_the_last_attempt():
    repository = FakeOutboxRepository()
    clock = FixedClock()
    outbox = outbox_service(repository, clock, max_attempts=2)
    await outbox.enqueue_job("x", {}, dedupe_key=None)

    [first] = await outbox.claim(KIND_JOB, 1)
    assert await outbox.retry_or_fail(first, "RuntimeError") == RESULT_RETRY
    stored = await repository.get(first.id)
    assert stored is not None
    assert stored.status == STATUS_PENDING
    assert stored.available_at == NOW + timedelta(seconds=60)
    assert stored.last_error == "RuntimeError"

    clock.advance(timedelta(seconds=60))
    [second] = await outbox.claim(KIND_JOB, 1)
    assert await outbox.retry_or_fail(second, "RuntimeError") == RESULT_FAILED
    stored = await repository.get(first.id)
    assert stored is not None
    assert (stored.status, stored.attempts) == (STATUS_FAILED, 2)
    assert stored.processed_at == clock.now()


async def test_release_hands_messages_back_without_using_up_an_attempt():
    repository = FakeOutboxRepository()
    outbox = outbox_service(repository)
    await outbox.enqueue_job("x", {}, dedupe_key=None)
    claimed = await outbox.claim(KIND_JOB, 1)

    assert await outbox.release(claimed) == 1

    [message] = repository.all()
    assert (message.status, message.attempts, message.locked_until) == (
        STATUS_PENDING,
        0,
        None,
    )


async def test_an_operator_retry_resets_a_failed_message():
    repository = FakeOutboxRepository()
    clock = FixedClock()
    outbox = outbox_service(repository, clock, max_attempts=1)
    await outbox.enqueue_job("x", {}, dedupe_key=None)
    [claimed] = await outbox.claim(KIND_JOB, 1)
    await outbox.retry_or_fail(claimed, "RuntimeError")
    clock.advance(timedelta(hours=2))

    request = await outbox.retry_now(claimed.id)

    assert request.result == RETRY_QUEUED
    assert request.message is not None and request.message.status == STATUS_FAILED
    stored = await repository.get(claimed.id)
    assert stored is not None
    assert (stored.status, stored.attempts, stored.last_error) == (
        STATUS_PENDING,
        0,
        None,
    )
    assert stored.available_at == clock.now()


async def test_an_operator_retry_leaves_done_and_unknown_messages_alone():
    repository = FakeOutboxRepository()
    outbox = outbox_service(repository)
    await outbox.enqueue_job("x", {}, dedupe_key=None)
    [claimed] = await outbox.claim(KIND_JOB, 1)
    await outbox.complete(claimed)

    assert (await outbox.retry_now(claimed.id)).result == RETRY_NOT_RETRYABLE
    assert (await outbox.retry_now(uuid.uuid4())).result == RETRY_NOT_FOUND
    stored = await repository.get(claimed.id)
    assert stored is not None and stored.status == STATUS_DONE


async def test_stats_count_by_status_and_ignore_messages_still_backing_off():
    repository = FakeOutboxRepository()
    clock = FixedClock()
    outbox = outbox_service(repository, clock)
    await outbox.enqueue_job("x", {}, dedupe_key=None)
    clock.advance(timedelta(seconds=30))
    await outbox.enqueue_job("y", {}, dedupe_key=None)
    clock.advance(timedelta(seconds=90))

    stats = await outbox.stats()

    assert stats.counts == {STATUS_PENDING: 2}
    assert stats.oldest_pending_seconds == 120

    # The oldest fails and goes into backoff: it is no longer "waiting".
    [claimed] = await outbox.claim(KIND_JOB, 1)
    await outbox.retry_or_fail(claimed, "RuntimeError")
    stats = await outbox.stats()
    assert stats.oldest_pending_seconds == 90


async def test_stats_of_an_empty_outbox():
    stats = await outbox_service().stats()

    assert (stats.pending, stats.failed, stats.oldest_pending_seconds) == (0, 0, None)
