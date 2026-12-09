"""The outbox: queueing follow-up work, and taking it through its lifecycle."""

import uuid
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

from src.application.ports.clock import Clock
from src.application.ports.transactions import Transactions
from src.domain.entities.outbox_message import (
    DEFAULT_MAX_ATTEMPTS,
    EVENT_WAIT_DELAY,
    KIND_EVENT,
    KIND_JOB,
    RESULT_FAILED,
    RESULT_RETRY,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
    OutboxMessage,
    retry_delay,
)
from src.infrastructure.repositories.outbox_repository import OutboxRepository

# Long enough for the slowest job (an LLM call with its own timeout, then an
# embedding); a worker that dies keeps its messages no longer than this.
DEFAULT_LEASE = timedelta(minutes=5)

# What an operator's retry reports back.
RETRY_QUEUED = "queued"
RETRY_NOT_FOUND = "not_found"
RETRY_NOT_RETRYABLE = "not_retryable"


@dataclass(frozen=True, slots=True)
class OutboxStats:
    counts: dict[str, int] = field(default_factory=dict)
    # How long the longest-waiting due message has been waiting to be picked
    # up; None when nothing is pending. A message still in its retry backoff
    # is not waiting yet, so it never counts.
    oldest_pending_seconds: float | None = None

    @property
    def pending(self) -> int:
        return self.counts.get(STATUS_PENDING, 0)

    @property
    def processing(self) -> int:
        return self.counts.get(STATUS_PROCESSING, 0)

    @property
    def failed(self) -> int:
        return self.counts.get(STATUS_FAILED, 0)


@dataclass(frozen=True, slots=True)
class RetryRequest:
    result: str
    # The message as it was before the retry; None when there is none.
    message: OutboxMessage | None = None


class OutboxService:
    def __init__(
        self,
        repository: OutboxRepository,
        clock: Clock,
        transactions: Transactions,
        *,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        lease: timedelta = DEFAULT_LEASE,
    ) -> None:
        if max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        self._repository = repository
        self._clock = clock
        self._transactions = transactions
        self._max_attempts = max_attempts
        self._lease = lease

    # --- queueing ----------------------------------------------------------

    async def enqueue_job(
        self, job_type: str, payload: dict[str, Any], *, dedupe_key: str | None
    ) -> bool:
        """Queue work for the worker; False when an identical one is pending."""
        return await self._enqueue(KIND_JOB, job_type, payload, dedupe_key)

    async def enqueue_event(
        self, event_type: str, payload: dict[str, Any], *, dedupe_key: str | None
    ) -> bool:
        """Queue an event to send; False when an identical one is pending.

        The payload holds ids only: the full event is built when it is sent,
        so it always reflects the rows as they are then.
        """
        return await self._enqueue(KIND_EVENT, event_type, payload, dedupe_key)

    async def _enqueue(
        self,
        kind: str,
        message_type: str,
        payload: dict[str, Any],
        dedupe_key: str | None,
    ) -> bool:
        now = self._clock.now()
        return await self._repository.add(
            OutboxMessage(
                kind=kind,
                type=message_type,
                payload=payload,
                dedupe_key=dedupe_key,
                available_at=now,
                created_at=now,
            )
        )

    # --- processing --------------------------------------------------------

    async def claim(self, kind: str, limit: int) -> list[OutboxMessage]:
        return await self._repository.claim_batch(
            kind, limit=limit, lease=self._lease, now=self._clock.now()
        )

    def savepoint(self) -> AbstractAsyncContextManager[None]:
        """Undo a message's own writes if its work fails, so the failure can
        still be recorded in the same transaction."""
        return self._transactions.savepoint()

    async def complete(self, message: OutboxMessage) -> None:
        await self._repository.mark_done(message.id, now=self._clock.now())

    async def fail(self, message: OutboxMessage, error: str) -> None:
        await self._repository.mark_failed(
            message.id, error=error, now=self._clock.now()
        )

    async def retry_or_fail(self, message: OutboxMessage, error: str) -> str:
        """Schedule another try with backoff, or give up once the attempts are
        used up. Returns which of the two it did."""
        if not message.has_attempts_left(self._max_attempts):
            await self.fail(message, error)
            return RESULT_FAILED
        await self._repository.mark_retry(
            message.id,
            error=error,
            available_at=self._clock.now() + retry_delay(message.attempts),
        )
        return RESULT_RETRY

    async def waits_for_jobs(self, message: OutboxMessage) -> bool:
        """Whether jobs about the same thing (the same dedupe key) are still
        to run or running: an event then waits, so it tells their results."""
        if message.dedupe_key is None:
            return False
        return await self._repository.has_unfinished_jobs(message.dedupe_key)

    async def defer(self, message: OutboxMessage) -> None:
        """Look again after EVENT_WAIT_DELAY, without using up an attempt."""
        await self._repository.defer(
            message.id, available_at=self._clock.now() + EVENT_WAIT_DELAY
        )

    async def release(self, messages: list[OutboxMessage]) -> int:
        return await self._repository.release([m.id for m in messages])

    # --- inspection --------------------------------------------------------

    async def list(self, *, status: str | None, limit: int) -> list[OutboxMessage]:
        return await self._repository.list(status=status, limit=limit)

    async def retry_now(self, message_id: uuid.UUID) -> RetryRequest:
        """Make a failed (or backing-off) message due now, with its attempts reset.

        A message being processed or already done is left alone.
        """
        message = await self._repository.get(message_id)
        if message is None:
            return RetryRequest(RETRY_NOT_FOUND)
        if not await self._repository.retry_now(message_id, now=self._clock.now()):
            return RetryRequest(RETRY_NOT_RETRYABLE, message)
        return RetryRequest(RETRY_QUEUED, message)

    async def stats(self) -> OutboxStats:
        counts = await self._repository.count_by_status()
        oldest = await self._repository.oldest_pending_available_at()
        waited = None
        if oldest is not None:
            waited = max(0.0, (self._clock.now() - oldest).total_seconds())
        return OutboxStats(counts=counts, oldest_pending_seconds=waited)
