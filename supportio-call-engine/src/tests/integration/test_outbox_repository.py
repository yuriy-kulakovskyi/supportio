"""The outbox's SQL: claims, leases, backoff and dedupe, against real Postgres."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from src.domain.entities.outbox_message import (
    KIND_EVENT,
    KIND_JOB,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
    OutboxMessage,
)
from src.infrastructure.db.repositories import SqlAlchemyOutboxRepository
from src.tests.fakes.clock import NOW

LEASE = timedelta(minutes=5)


def message(
    kind: str = KIND_JOB,
    message_type: str = "extract_bottlenecks",
    *,
    dedupe_key: str | None = None,
    at=NOW,
) -> OutboxMessage:
    return OutboxMessage(
        kind=kind,
        type=message_type,
        payload={"call_id": str(uuid.uuid4())},
        dedupe_key=dedupe_key,
        available_at=at,
        created_at=at,
    )


async def test_a_message_round_trips_with_its_payload(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    original = message(dedupe_key="k")

    assert await repository.add(original)

    stored = await repository.get(original.id)
    assert stored is not None
    assert (stored.kind, stored.type, stored.payload, stored.dedupe_key) == (
        original.kind,
        original.type,
        original.payload,
        "k",
    )
    assert (stored.status, stored.attempts, stored.created_at) == (
        STATUS_PENDING,
        0,
        NOW,
    )


async def test_a_pending_duplicate_is_skipped_until_the_first_is_done(
    session: AsyncSession,
):
    repository = SqlAlchemyOutboxRepository(session)
    first = message(dedupe_key="call-1")

    assert await repository.add(first)
    assert not await repository.add(message(dedupe_key="call-1"))
    # Another type, or another key, is other work.
    assert await repository.add(message(message_type="other", dedupe_key="call-1"))
    assert await repository.add(message(dedupe_key="call-2"))

    await repository.claim_batch(KIND_JOB, limit=10, lease=LEASE, now=NOW)
    await repository.mark_done(first.id, now=NOW)
    assert await repository.add(message(dedupe_key="call-1"))


async def test_a_claim_takes_due_messages_of_its_kind_oldest_first(
    session: AsyncSession,
):
    repository = SqlAlchemyOutboxRepository(session)
    later = message(at=NOW + timedelta(seconds=1))
    earlier = message(at=NOW)
    not_due = message(at=NOW + timedelta(hours=1))
    event = message(KIND_EVENT, "call.recorded")
    for m in (later, earlier, not_due, event):
        await repository.add(m)

    claimed = await repository.claim_batch(
        KIND_JOB, limit=10, lease=LEASE, now=NOW + timedelta(seconds=5)
    )

    assert [m.id for m in claimed] == [earlier.id, later.id]
    for m in claimed:
        assert (m.status, m.attempts) == (STATUS_PROCESSING, 1)
        assert m.locked_until == NOW + timedelta(seconds=5) + LEASE


async def test_an_expired_lease_is_reclaimed(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    original = message()
    await repository.add(original)
    await repository.claim_batch(KIND_JOB, limit=1, lease=LEASE, now=NOW)

    # The worker holding it died. Within the lease nobody else may take it...
    within = await repository.claim_batch(
        KIND_JOB, limit=1, lease=LEASE, now=NOW + LEASE - timedelta(seconds=1)
    )
    # ...after it, the next worker does.
    after = await repository.claim_batch(
        KIND_JOB, limit=1, lease=LEASE, now=NOW + LEASE + timedelta(seconds=1)
    )

    assert within == []
    assert [(m.id, m.attempts) for m in after] == [(original.id, 2)]


async def test_backoff_respects_available_at(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    original = message()
    await repository.add(original)
    await repository.claim_batch(KIND_JOB, limit=1, lease=LEASE, now=NOW)
    retry_at = NOW + timedelta(seconds=60)

    await repository.mark_retry(
        original.id, error="TimeoutError", available_at=retry_at
    )

    stored = await repository.get(original.id)
    assert stored is not None
    assert (stored.status, stored.last_error, stored.locked_until) == (
        STATUS_PENDING,
        "TimeoutError",
        None,
    )
    too_early = await repository.claim_batch(
        KIND_JOB, limit=1, lease=LEASE, now=retry_at - timedelta(seconds=1)
    )
    on_time = await repository.claim_batch(KIND_JOB, limit=1, lease=LEASE, now=retry_at)
    assert too_early == []
    assert [m.id for m in on_time] == [original.id]


async def test_failed_release_and_operator_retry(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    failing, released = message(), message()
    await repository.add(failing)
    await repository.add(released)
    await repository.claim_batch(KIND_JOB, limit=2, lease=LEASE, now=NOW)

    await repository.mark_failed(failing.id, error="RuntimeError", now=NOW)
    assert await repository.release([released.id]) == 1

    assert await repository.count_by_status() == {STATUS_FAILED: 1, STATUS_PENDING: 1}
    back = await repository.get(released.id)
    assert back is not None and (back.status, back.attempts) == (STATUS_PENDING, 0)
    assert [m.id for m in await repository.list(status=STATUS_FAILED, limit=10)] == [
        failing.id
    ]

    later = NOW + timedelta(hours=1)
    assert await repository.retry_now(failing.id, now=later)
    again = await repository.get(failing.id)
    assert again is not None
    assert (again.status, again.attempts, again.last_error, again.available_at) == (
        STATUS_PENDING,
        0,
        None,
        later,
    )
    assert await repository.oldest_pending_available_at() == NOW


async def test_done_messages_cannot_be_retried_or_marked_again(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    original = message()
    await repository.add(original)
    await repository.claim_batch(KIND_JOB, limit=1, lease=LEASE, now=NOW)
    await repository.mark_done(original.id, now=NOW)

    assert not await repository.retry_now(original.id, now=NOW)
    await repository.mark_failed(original.id, error="late", now=NOW)

    stored = await repository.get(original.id)
    assert stored is not None
    assert (stored.status, stored.last_error, stored.processed_at) == (
        STATUS_DONE,
        None,
        NOW,
    )


# --- concurrency: needs committed rows and two real connections ---------------


@pytest.fixture
async def committed(database_url: str) -> AsyncIterator[list[OutboxMessage]]:
    """Ten due jobs, committed, then removed again whatever the test did."""
    engine = create_async_engine(database_url, poolclass=NullPool)
    messages = [message(dedupe_key=f"concurrency-{n}") for n in range(10)]
    try:
        async with AsyncSession(engine) as setup:
            repository = SqlAlchemyOutboxRepository(setup)
            for m in messages:
                await repository.add(m)
            await setup.commit()
        yield messages
    finally:
        async with engine.begin() as connection:
            await connection.execute(
                text("DELETE FROM outbox WHERE dedupe_key LIKE 'concurrency-%'")
            )
        await engine.dispose()


async def test_two_open_claims_never_share_a_row(
    database_url: str, committed: list[OutboxMessage]
):
    engine = create_async_engine(database_url, poolclass=NullPool)
    try:
        async with AsyncSession(engine) as first, AsyncSession(engine) as second:
            # The first claim's transaction stays open, its rows locked.
            mine = await SqlAlchemyOutboxRepository(first).claim_batch(
                KIND_JOB, limit=6, lease=LEASE, now=NOW
            )
            theirs = await SqlAlchemyOutboxRepository(second).claim_batch(
                KIND_JOB, limit=6, lease=LEASE, now=NOW
            )
            await first.rollback()
            await second.rollback()
    finally:
        await engine.dispose()

    assert len(mine) == 6
    assert len(theirs) == 4
    assert {m.id for m in mine}.isdisjoint({m.id for m in theirs})
    assert {m.id for m in mine} | {m.id for m in theirs} == {m.id for m in committed}


async def test_concurrent_workers_claim_every_row_exactly_once(
    database_url: str, committed: list[OutboxMessage]
):
    engine = create_async_engine(database_url, poolclass=NullPool)

    async def worker() -> list[uuid.UUID]:
        taken: list[uuid.UUID] = []
        while True:
            async with AsyncSession(engine) as session:
                batch = await SqlAlchemyOutboxRepository(session).claim_batch(
                    KIND_JOB, limit=2, lease=LEASE, now=NOW
                )
                await session.commit()
            if not batch:
                return taken
            taken.extend(m.id for m in batch)

    try:
        results = await asyncio.gather(*(worker() for _ in range(4)))
    finally:
        await engine.dispose()

    taken = [message_id for result in results for message_id in result]
    assert sorted(taken) == sorted(m.id for m in committed)


async def test_an_event_sees_the_unfinished_jobs_of_its_key(session: AsyncSession):
    repository = SqlAlchemyOutboxRepository(session)
    job = message(dedupe_key="call-1")
    await repository.add(job)
    await repository.add(message(KIND_EVENT, "call.recorded", dedupe_key="call-2"))

    pending = await repository.has_unfinished_jobs("call-1")
    await repository.claim_batch(KIND_JOB, limit=1, lease=LEASE, now=NOW)
    processing = await repository.has_unfinished_jobs("call-1")
    await repository.mark_done(job.id, now=NOW)
    done = await repository.has_unfinished_jobs("call-1")

    assert (pending, processing, done) == (True, True, False)
    # An event is never a job to wait for.
    assert not await repository.has_unfinished_jobs("call-2")


async def test_a_deferred_message_waits_without_using_an_attempt(
    session: AsyncSession,
):
    repository = SqlAlchemyOutboxRepository(session)
    event = message(KIND_EVENT, "call.recorded")
    await repository.add(event)
    await repository.claim_batch(KIND_EVENT, limit=1, lease=LEASE, now=NOW)
    later = NOW + timedelta(seconds=30)

    await repository.defer(event.id, available_at=later)

    stored = await repository.get(event.id)
    assert stored is not None
    assert (stored.status, stored.attempts, stored.available_at) == (
        STATUS_PENDING,
        0,
        later,
    )
    assert await repository.claim_batch(KIND_EVENT, limit=1, lease=LEASE, now=NOW) == []
