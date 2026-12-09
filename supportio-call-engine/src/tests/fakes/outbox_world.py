"""The outbox use cases wired over fakes, as the worker sees them.

Every unit of work builds fresh use cases over the same fake storage, like
the real worker builds them over a fresh session.
"""

import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable, Mapping
from contextlib import asynccontextmanager
from typing import Any

from prometheus_client import CollectorRegistry

from src.application.events.base import EventBuilder
from src.application.events.registry import EventBuilderRegistry
from src.application.jobs.base import Job, JobOutcome
from src.application.jobs.registry import JobRegistry
from src.application.services.event_service import EventService
from src.application.services.outbox_service import OutboxService
from src.application.use_cases.claim_outbox_batch import ClaimOutboxBatchUseCase
from src.application.use_cases.get_outbox_stats import GetOutboxStatsUseCase
from src.application.use_cases.process_outbox_message import (
    ProcessOutboxMessageUseCase,
)
from src.application.use_cases.release_outbox_messages import (
    ReleaseOutboxMessagesUseCase,
)
from src.domain.entities.outbox_message import (
    JOB_EXTRACT_BOTTLENECKS,
    KIND_EVENT,
    KIND_JOB,
    OutboxMessage,
)
from src.infrastructure.metrics.worker_metrics import WorkerMetrics
from src.tests.fakes.clock import FixedClock
from src.tests.fakes.event_publisher import RecordingEventPublisher
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.repositories import FakeOutboxRepository
from src.tests.fakes.transactions import FakeTransactions
from src.worker.runner import WorkerUseCases


class StubJob(Job):
    """Records every payload it ran with; fails while `failing` is set.

    The failure message carries a phone number on purpose: it must never
    reach the stored row.
    """

    def __init__(
        self,
        job_type: str = JOB_EXTRACT_BOTTLENECKS,
        *,
        failing: bool = False,
        on_run: Callable[[], Awaitable[None]] | None = None,
    ) -> None:
        self._type = job_type
        self.failing = failing
        self.on_run = on_run
        self.runs: list[Mapping[str, Any]] = []

    @property
    def type(self) -> str:
        return self._type

    async def run(self, payload: Mapping[str, Any]) -> JobOutcome:
        self.runs.append(payload)
        if self.on_run is not None:
            await self.on_run()
        if self.failing:
            raise RuntimeError("model timed out for caller +380509998877")
        return JobOutcome("did the thing")


class StubEventBuilder(EventBuilder):
    def __init__(self, event_type: str, payload: dict[str, Any] | None) -> None:
        self._type = event_type
        self._payload = payload

    @property
    def type(self) -> str:
        return self._type

    async def build(self, payload: Mapping[str, Any]) -> dict[str, Any] | None:
        return self._payload


class OutboxWorld:
    def __init__(
        self,
        jobs: Iterable[Job] = (),
        builders: Iterable[EventBuilder] = (),
        *,
        publisher: RecordingEventPublisher | None = None,
        max_attempts: int = 8,
    ) -> None:
        self.repository = FakeOutboxRepository()
        self.clock = FixedClock()
        self.transactions = FakeTransactions()
        self.publisher = publisher or RecordingEventPublisher()
        self.log_context = RecordingLogContext()
        self.metrics = WorkerMetrics(CollectorRegistry())
        self.jobs = list(jobs)
        self.builders = list(builders)
        self.max_attempts = max_attempts
        self.commits = 0

    @property
    def outbox(self) -> OutboxService:
        return OutboxService(
            self.repository,
            self.clock,
            self.transactions,
            max_attempts=self.max_attempts,
        )

    def process_use_case(self) -> ProcessOutboxMessageUseCase:
        return ProcessOutboxMessageUseCase(
            self.outbox,
            JobRegistry(self.jobs),
            EventBuilderRegistry(self.builders),
            EventService(self.publisher),
            log_context=self.log_context,
        )

    @asynccontextmanager
    async def unit_of_work(self) -> AsyncIterator[WorkerUseCases]:
        outbox = self.outbox
        yield WorkerUseCases(
            claim=ClaimOutboxBatchUseCase(outbox),
            process=self.process_use_case(),
            release=ReleaseOutboxMessagesUseCase(outbox),
            stats=GetOutboxStatsUseCase(outbox),
        )
        self.commits += 1

    async def add_job(
        self, job_type: str, *, dedupe_key: str | None = None, **payload: Any
    ) -> uuid.UUID:
        return await self._add(KIND_JOB, job_type, payload, dedupe_key)

    async def add_event(
        self, event_type: str, *, dedupe_key: str | None = None, **payload: Any
    ) -> uuid.UUID:
        return await self._add(KIND_EVENT, event_type, payload, dedupe_key)

    async def _add(
        self, kind: str, message_type: str, payload: dict, dedupe_key: str | None
    ) -> uuid.UUID:
        now = self.clock.now()
        message = OutboxMessage(
            kind=kind,
            type=message_type,
            payload=payload,
            dedupe_key=dedupe_key,
            available_at=now,
            created_at=now,
        )
        await self.repository.add(message)
        return message.id

    def stored(self, message_id: uuid.UUID) -> OutboxMessage:
        return self.repository.messages[message_id]

    async def claim_one(self, kind: str = KIND_JOB) -> OutboxMessage:
        [message] = await self.outbox.claim(kind, 1)
        return message
