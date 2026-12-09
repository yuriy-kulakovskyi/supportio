"""Use case: do what one claimed outbox message stands for, and record how it went.

A job is run; an event is built from the current rows and sent. The work
runs inside a savepoint, so when it fails its own writes are undone while
the failure is still recorded in the same transaction: a retry with backoff,
or -- once the attempts are used up, or when retrying cannot help -- failed.
"""

import contextlib
import logging
import uuid
from dataclasses import dataclass

from src.application.events.registry import EventBuilderRegistry
from src.application.jobs.registry import JobRegistry
from src.application.ports.log_context import LogContext, NullLogContext
from src.application.services.event_service import EventService
from src.application.services.outbox_service import OutboxService
from src.domain.entities.outbox_message import (
    KIND_EVENT,
    KIND_JOB,
    RESULT_DEFERRED,
    RESULT_DONE,
    RESULT_FAILED,
    OutboxMessage,
)
from src.domain.errors.outbox import PermanentMessageError, UnknownMessageTypeError
from src.domain.value_objects.business import BusinessSlug, InvalidBusinessSlugError

logger = logging.getLogger(__name__)

SKIPPED_EVENT = "skipped: nothing the consumer takes"


@dataclass(frozen=True, slots=True)
class ProcessOutcome:
    kind: str
    type: str
    # RESULT_DONE, RESULT_RETRY, RESULT_FAILED or RESULT_DEFERRED.
    result: str


class ProcessOutboxMessageUseCase:
    def __init__(
        self,
        outbox: OutboxService,
        jobs: JobRegistry,
        events: EventBuilderRegistry,
        event_service: EventService,
        *,
        log_context: LogContext | None = None,
    ) -> None:
        self._outbox = outbox
        self._jobs = jobs
        self._events = events
        self._event_service = event_service
        self._log_context = log_context or NullLogContext()

    async def execute(self, message: OutboxMessage) -> ProcessOutcome:
        self._bind_context(message)
        if message.kind == KIND_EVENT and await self._outbox.waits_for_jobs(message):
            # An event tells what its jobs found (the cases a call taught),
            # so it goes out once they have run or failed for good.
            await self._outbox.defer(message)
            logger.info(
                "Outbox event %s %s waits for its jobs", message.type, message.id
            )
            return ProcessOutcome(message.kind, message.type, RESULT_DEFERRED)

        try:
            async with self._outbox.savepoint():
                summary = await self._run(message)
        except PermanentMessageError as exc:
            # The class and code only: the text may quote the payload.
            logger.error(
                "Outbox %s %s %s failed for good (%s)",
                message.kind,
                message.type,
                message.id,
                exc.code,
            )
            await self._outbox.fail(message, exc.code)
            return ProcessOutcome(message.kind, message.type, RESULT_FAILED)
        except Exception as exc:
            # Only the class name is stored on the row, where an operator
            # reads it; the traceback, which may quote personal data, goes
            # to the log alone.
            logger.exception(
                "Outbox %s %s %s failed on attempt %d",
                message.kind,
                message.type,
                message.id,
                message.attempts,
            )
            result = await self._outbox.retry_or_fail(message, type(exc).__name__)
            if result == RESULT_FAILED:
                logger.error(
                    "Outbox %s %s %s gave up after %d attempts",
                    message.kind,
                    message.type,
                    message.id,
                    message.attempts,
                )
            return ProcessOutcome(message.kind, message.type, result)

        await self._outbox.complete(message)
        logger.info(
            "Outbox %s %s %s done: %s", message.kind, message.type, message.id, summary
        )
        return ProcessOutcome(message.kind, message.type, RESULT_DONE)

    async def _run(self, message: OutboxMessage) -> str:
        if message.kind == KIND_JOB:
            outcome = await self._jobs.get(message.type).run(message.payload)
            return outcome.summary

        if message.kind == KIND_EVENT:
            payload = await self._events.get(message.type).build(message.payload)
            if payload is None:
                return SKIPPED_EVENT
            await self._event_service.publish(message, payload)
            return "published"

        raise UnknownMessageTypeError(message.kind, message.type)

    def _bind_context(self, message: OutboxMessage) -> None:
        """Tag this message's log lines with the agent and business it is for.

        Best effort: a payload without them, or with a malformed one, is
        logged without, never failed for it.
        """
        try:
            agent_id = uuid.UUID(str(message.payload.get("agent_id")))
        except ValueError:
            agent_id = None
        if agent_id is not None:
            self._log_context.bind_agent(agent_id)

        raw_business = message.payload.get("business_id")
        if isinstance(raw_business, str):
            with contextlib.suppress(InvalidBusinessSlugError):
                self._log_context.bind_business(
                    BusinessSlug.parse_or_none(raw_business)
                )
