"""The outbox's transactional promises, against real Postgres.

The call and its follow-up work commit together or not at all; and a
message whose work fails has that work undone while the failure itself is
still recorded.
"""

import uuid
from collections.abc import Mapping
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.application.events.registry import EventBuilderRegistry
from src.application.jobs.base import Job, JobOutcome
from src.application.jobs.registry import JobRegistry
from src.application.services.call_history_service import CallHistoryService
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.embedding_service import EmbeddingService
from src.application.services.event_service import EventService
from src.application.services.outbox_service import OutboxService
from src.application.use_cases.process_outbox_message import (
    ProcessOutboxMessageUseCase,
)
from src.application.use_cases.record_end_of_call import (
    STATUS_RECORDED,
    RecordEndOfCallCommand,
    RecordEndOfCallUseCase,
)
from src.domain.entities.call import Call
from src.domain.entities.outbox_message import (
    KIND_JOB,
    RESULT_RETRY,
    STATUS_PENDING,
)
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.models import CallModel, OutboxMessageModel
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyCallRepository,
    SqlAlchemyOutboxRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.transactions import SqlAlchemyTransactions
from src.tests.fakes import FakeEmbeddingProvider
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.event_publisher import RecordingEventPublisher
from src.tests.integration.helpers import saved_agent

DIALLED = "+380671234567"


def outbox_service(session: AsyncSession) -> OutboxService:
    return OutboxService(
        SqlAlchemyOutboxRepository(session),
        FixedClock(),
        SqlAlchemyTransactions(session),
    )


def record_end_of_call(
    session: AsyncSession, outbox: OutboxService | None = None
) -> RecordEndOfCallUseCase:
    return RecordEndOfCallUseCase(
        CallRoutingService(
            SqlAlchemyPhoneNumberRepository(session),
            SqlAlchemyAgentRepository(session),
        ),
        CallHistoryService(
            SqlAlchemyCallRepository(session),
            EmbeddingService(FakeEmbeddingProvider()),
            FixedClock(),
        ),
        outbox or outbox_service(session),
    )


async def routed_agent(session: AsyncSession) -> None:
    agent = await saved_agent(session)
    await SqlAlchemyPhoneNumberRepository(session).save(
        PhoneNumber(created_at=NOW, number=E164Number(DIALLED), agent_id=agent.id)
    )


def report(vapi_call_id: str = "vapi-1") -> RecordEndOfCallCommand:
    return RecordEndOfCallCommand(
        vapi_call_id=vapi_call_id,
        dialled_number=DIALLED,
        caller_number="+380509998877",
        transcript="User: hi",
    )


async def count(session: AsyncSession, model) -> int:
    return await session.scalar(select(func.count()).select_from(model)) or 0


async def test_the_call_and_its_outbox_rows_are_written_together(
    session: AsyncSession,
):
    await routed_agent(session)

    outcome = await record_end_of_call(session).execute(report())

    assert outcome.status == STATUS_RECORDED
    assert await count(session, CallModel) == 1
    assert await count(session, OutboxMessageModel) == 3


async def test_a_call_that_fails_to_save_leaves_no_outbox_rows(session: AsyncSession):
    await routed_agent(session)

    # Longer than the column: Postgres refuses the call row.
    with pytest.raises(Exception, match="value too long"):
        async with session.begin_nested():
            await record_end_of_call(session).execute(report("x" * 500))

    assert await count(session, CallModel) == 0
    assert await count(session, OutboxMessageModel) == 0


async def test_a_failure_after_some_outbox_rows_takes_the_call_and_them_back(
    session: AsyncSession,
):
    await routed_agent(session)

    class EventWriteFails(OutboxService):
        async def enqueue_event(self, *args: Any, **kwargs: Any) -> bool:
            raise ConnectionError("lost the database half-way")

    outbox = EventWriteFails(
        SqlAlchemyOutboxRepository(session),
        FixedClock(),
        SqlAlchemyTransactions(session),
    )
    with pytest.raises(ConnectionError):
        async with session.begin_nested():
            await record_end_of_call(session, outbox).execute(report())

    assert await count(session, CallModel) == 0
    assert await count(session, OutboxMessageModel) == 0


class WritesThenFails(Job):
    """Writes a call row, then fails: the write must not survive."""

    def __init__(self, session: AsyncSession, agent_id: uuid.UUID) -> None:
        self._calls = SqlAlchemyCallRepository(session)
        self._agent_id = agent_id

    @property
    def type(self) -> str:
        return "writes_then_fails"

    async def run(self, payload: Mapping[str, Any]) -> JobOutcome:
        await self._calls.save(
            Call(created_at=NOW, agent_id=self._agent_id, vapi_call_id="half-done")
        )
        raise RuntimeError("failed after writing")


async def test_a_failed_job_is_undone_but_its_failure_is_recorded(
    session: AsyncSession,
):
    agent = await saved_agent(session)
    outbox = outbox_service(session)
    await outbox.enqueue_job("writes_then_fails", {}, dedupe_key=None)
    [message] = await outbox.claim(KIND_JOB, 1)
    use_case = ProcessOutboxMessageUseCase(
        outbox,
        JobRegistry([WritesThenFails(session, agent.id)]),
        EventBuilderRegistry([]),
        EventService(RecordingEventPublisher()),
    )

    outcome = await use_case.execute(message)

    assert outcome.result == RESULT_RETRY
    assert await count(session, CallModel) == 0
    stored = await SqlAlchemyOutboxRepository(session).get(message.id)
    assert stored is not None
    assert (stored.status, stored.attempts, stored.last_error) == (
        STATUS_PENDING,
        1,
        "RuntimeError",
    )
