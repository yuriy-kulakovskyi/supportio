"""The worker's loop: claim, process one message per transaction, repeat.

An entry point like the CLIs and the webhook controller: it parses nothing
but time and signals, calls one use case per unit of work, and measures
what happened. Everything the work itself means lives in the use cases.
"""

import asyncio
import contextlib
import logging
import time
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager, AbstractContextManager
from dataclasses import dataclass

from src.application.use_cases.claim_outbox_batch import (
    ClaimOutboxBatchCommand,
    ClaimOutboxBatchUseCase,
)
from src.application.use_cases.get_outbox_stats import (
    GetOutboxStatsQuery,
    GetOutboxStatsUseCase,
)
from src.application.use_cases.process_outbox_message import (
    ProcessOutboxMessageUseCase,
)
from src.application.use_cases.release_outbox_messages import (
    ReleaseOutboxMessagesUseCase,
)
from src.domain.entities.outbox_message import (
    KIND_EVENT,
    KIND_JOB,
    RESULT_RETRY,
    OutboxMessage,
)
from src.infrastructure.metrics.worker_metrics import WorkerMetrics

logger = logging.getLogger(__name__)

# Jobs first: they are what the webhook used to make callers wait for.
KINDS_IN_ORDER = (KIND_JOB, KIND_EVENT)

# The backlog is measured on every loop, but warned about at most this often:
# an idle worker loops every couple of seconds, and one warning a minute says
# all there is to say.
STALE_WARNING_INTERVAL_SECONDS = 60.0


@dataclass(frozen=True, slots=True)
class WorkerUseCases:
    """What one unit of work may call. Each unit calls exactly one of them."""

    claim: ClaimOutboxBatchUseCase
    process: ProcessOutboxMessageUseCase
    release: ReleaseOutboxMessagesUseCase
    stats: GetOutboxStatsUseCase


# One transaction: committed when the block exits cleanly, rolled back when
# it raises.
UnitOfWork = Callable[[], AbstractAsyncContextManager[WorkerUseCases]]


def _no_log_scope() -> AbstractContextManager[None]:
    return contextlib.nullcontext()


class Worker:
    def __init__(
        self,
        unit_of_work: UnitOfWork,
        *,
        batch_size: int = 10,
        poll_seconds: float = 2.0,
        stale_warning_seconds: float | None = None,
        metrics: WorkerMetrics | None = None,
        heartbeat: Callable[[], None] = lambda: None,
        log_scope: Callable[[], AbstractContextManager[None]] = _no_log_scope,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        self._unit_of_work = unit_of_work
        self._batch_size = batch_size
        self._poll_seconds = poll_seconds
        self._stale_warning_seconds = stale_warning_seconds
        self._metrics = metrics or WorkerMetrics()
        self._heartbeat = heartbeat
        self._log_scope = log_scope
        self._monotonic = monotonic
        self._stop = asyncio.Event()
        self._last_stale_check: float | None = None

    @property
    def stopping(self) -> bool:
        return self._stop.is_set()

    def stop(self) -> None:
        """Finish the message in hand, hand back the rest, then leave `run`.

        Safe to call from a signal handler, and more than once.
        """
        self._stop.set()

    async def run(self) -> None:
        while not self.stopping:
            try:
                handled = await self.run_once()
            except Exception:
                # The database is down, most likely. Nothing is lost: claimed
                # rows come back once their lease runs out. The heartbeat is
                # not touched, so a health check sees the worker is stuck.
                logger.exception(
                    "Worker loop failed; trying again in %.0f s", self._poll_seconds
                )
                await self._idle()
                continue
            self._heartbeat()
            if handled == 0:
                await self._idle()

    async def run_once(self) -> int:
        """One pass over every kind of message; returns how many were taken."""
        await self._refresh_backlog()
        handled = 0
        for kind in KINDS_IN_ORDER:
            if self.stopping:
                break
            handled += await self._drain(kind)
        return handled

    # --- internals ---------------------------------------------------------

    async def _idle(self) -> None:
        # Woken early by stop(), so shutting down never waits out a poll.
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(self._stop.wait(), self._poll_seconds)

    async def _drain(self, kind: str) -> int:
        # Its own transaction, committed before any message is processed:
        # the claim must stand even if processing one of them fails.
        async with self._unit_of_work() as use_cases:
            batch = await use_cases.claim.execute(
                ClaimOutboxBatchCommand(kind=kind, limit=self._batch_size)
            )
        for index, message in enumerate(batch):
            if self.stopping:
                await self._release(batch[index:])
                break
            await self._process(message)
        return len(batch)

    async def _process(self, message: OutboxMessage) -> None:
        started = time.perf_counter()
        try:
            with self._log_scope():
                async with self._unit_of_work() as use_cases:
                    outcome = await use_cases.process.execute(message)
            result = outcome.result
        except Exception:
            # The outcome could not be recorded -- the commit failed, say.
            # The row is still claimed, so it is retried once its lease runs
            # out; counted as a retry, which is what it becomes.
            logger.exception(
                "Outbox message %s: outcome not recorded; it is retried after "
                "its lease expires",
                message.id,
            )
            result = RESULT_RETRY
        self._metrics.observe_message(
            message.kind, message.type, result, time.perf_counter() - started
        )

    async def _release(self, messages: list[OutboxMessage]) -> None:
        try:
            async with self._unit_of_work() as use_cases:
                await use_cases.release.execute(messages)
        except Exception:
            # Not fatal: the lease hands them back anyway, only later.
            logger.exception("Could not release %d claimed message(s)", len(messages))

    async def _refresh_backlog(self) -> None:
        async with self._unit_of_work() as use_cases:
            stats = await use_cases.stats.execute(
                GetOutboxStatsQuery(warn_after_seconds=self._stale_threshold_now())
            )
        self._metrics.set_backlog(
            pending=stats.pending,
            failed=stats.failed,
            oldest_pending_seconds=stats.oldest_pending_seconds,
        )

    def _stale_threshold_now(self) -> float | None:
        """The warning threshold, on the loops that may warn; None on the rest."""
        if self._stale_warning_seconds is None:
            return None
        now = self._monotonic()
        last = self._last_stale_check
        if last is not None and now - last < STALE_WARNING_INTERVAL_SECONDS:
            return None
        self._last_stale_check = now
        return self._stale_warning_seconds
