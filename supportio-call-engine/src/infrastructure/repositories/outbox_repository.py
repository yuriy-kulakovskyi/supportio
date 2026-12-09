import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timedelta

from src.domain.entities.outbox_message import OutboxMessage


class OutboxRepository(ABC):
    """Follow-up work, stored next to the rows that caused it.

    Every moment is passed in rather than read from the database clock, so
    the caller's Clock decides it and a test can pin it.
    """

    @abstractmethod
    async def add(self, message: OutboxMessage) -> bool:
        """Insert unless a pending message with the same type and dedupe key
        already exists; True when it was inserted.

        A message without a dedupe key is always inserted.
        """

    @abstractmethod
    async def claim_batch(
        self, kind: str, *, limit: int, lease: timedelta, now: datetime
    ) -> list[OutboxMessage]:
        """Lock up to `limit` messages of `kind` for one worker, oldest due first.

        Due pending messages, and processing ones whose lease ran out, are
        moved to processing with a new lease and one more attempt. Messages
        another worker holds are skipped, never waited for or shared.
        """

    @abstractmethod
    async def mark_done(self, message_id: uuid.UUID, *, now: datetime) -> None: ...

    @abstractmethod
    async def mark_retry(
        self, message_id: uuid.UUID, *, error: str, available_at: datetime
    ) -> None:
        """Back to pending, not to be picked up before `available_at`."""

    @abstractmethod
    async def defer(self, message_id: uuid.UUID, *, available_at: datetime) -> None:
        """Back to pending until `available_at`, the attempt it counted
        undone: waiting for other work is not a failure."""

    @abstractmethod
    async def has_unfinished_jobs(self, dedupe_key: str) -> bool:
        """Whether a job with this dedupe key is still pending or processing."""

    @abstractmethod
    async def mark_failed(
        self, message_id: uuid.UUID, *, error: str, now: datetime
    ) -> None:
        """Given up on: kept for inspection, never picked up again by itself."""

    @abstractmethod
    async def release(self, message_ids: list[uuid.UUID]) -> int:
        """Hand claimed messages back unprocessed, as if never claimed.

        For a worker that is stopping: the attempt it counted is undone, so
        a restart does not use up a message's retries. Returns how many
        messages were released.
        """

    @abstractmethod
    async def get(self, message_id: uuid.UUID) -> OutboxMessage | None: ...

    @abstractmethod
    async def list(self, *, status: str | None, limit: int) -> list[OutboxMessage]:
        """Newest first; every status when `status` is None."""

    @abstractmethod
    async def retry_now(self, message_id: uuid.UUID, *, now: datetime) -> bool:
        """Make a pending or failed message due now, with a fresh set of
        attempts; True when it was one of those."""

    @abstractmethod
    async def count_by_status(self) -> dict[str, int]:
        """Statuses with no messages are left out."""

    @abstractmethod
    async def oldest_pending_available_at(self) -> datetime | None:
        """When the longest-waiting pending message became due, if any."""
