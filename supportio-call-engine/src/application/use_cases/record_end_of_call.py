"""Use case: persist a finished call, and queue what is to follow from it.

Runs once per end-of-call report, while Vapi waits for the reply. So it only
records: the call row, plus outbox rows for the slow follow-up work
(learning resolved cases and the caller's name, both LLM calls) and for the
`call.recorded` event. All of them go through the request's one session, so
they commit together or not at all. The worker does the rest.
"""

import logging
import re
from dataclasses import dataclass
from datetime import datetime

from src.application.ports.log_context import LogContext, NullLogContext
from src.application.services.call_history_service import CallHistoryService
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.outbox_service import OutboxService
from src.domain.entities.call import Call
from src.domain.entities.outbox_message import (
    EVENT_CALL_RECORDED,
    JOB_EXTRACT_BOTTLENECKS,
    JOB_LEARN_CALLER_PROFILE,
)
from src.domain.errors.routing import BusinessNotAssignedError, CallRoutingError
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import (
    E164Number,
    InvalidPhoneNumberError,
    mask_phone,
)

logger = logging.getLogger(__name__)

STATUS_RECORDED = "recorded"
STATUS_IGNORED = "ignored"


@dataclass(frozen=True, slots=True)
class RecordEndOfCallCommand:
    # Raw, as reported: deciding what is usable is this use case's job.
    vapi_call_id: str | None
    dialled_number: str | None
    # Who rang in; absent when the caller withheld their number.
    caller_number: str | None = None
    transcript: str = ""
    summary: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    # Vapi's code for why the call ended. Logged only: it says why a caller
    # was cut off, which the transcript alone cannot.
    ended_reason: str | None = None


@dataclass(frozen=True, slots=True)
class EndOfCallOutcome:
    status: str
    # The stored call; None when the report was ignored.
    call: Call | None = None
    # The follow-up work and events newly queued for the worker. A type an
    # earlier delivery of the same report already queued, and that is still
    # pending, is not queued twice and not listed.
    queued: tuple[str, ...] = ()


# Vapi's reasons are short kebab-case codes. Anything else is not trusted
# into a log line verbatim: it is reported as unknown.
_ENDED_REASON = re.compile(r"^[a-z0-9][a-z0-9.-]{0,79}$")


def _ended_reason_label(raw: str | None) -> str:
    if raw is None:
        return "-"
    return raw if _ENDED_REASON.match(raw) else "unrecognised"


class RecordEndOfCallUseCase:
    def __init__(
        self,
        call_routing: CallRoutingService,
        call_history: CallHistoryService,
        outbox: OutboxService,
        *,
        extraction_enabled: bool = True,
        caller_profile_enabled: bool = True,
        log_context: LogContext | None = None,
    ) -> None:
        self._call_routing = call_routing
        self._call_history = call_history
        self._outbox = outbox
        self._extraction_enabled = extraction_enabled
        self._caller_profile_enabled = caller_profile_enabled
        self._log_context = log_context or NullLogContext()

    async def execute(self, command: RecordEndOfCallCommand) -> EndOfCallOutcome:
        vapi_call_id = command.vapi_call_id
        dialled = command.dialled_number
        if not vapi_call_id or not dialled:
            logger.warning("end-of-call-report without a call id or dialled number")
            return EndOfCallOutcome(STATUS_IGNORED)

        try:
            number = E164Number.parse(dialled)
        except InvalidPhoneNumberError:
            logger.warning("Unparseable dialled number: %s", mask_phone(dialled))
            return EndOfCallOutcome(STATUS_IGNORED)

        try:
            agent_id = await self._call_routing.resolve_agent_id(number)
        except CallRoutingError as exc:
            logger.warning("end-of-call-report not routed: %s", exc)
            return EndOfCallOutcome(STATUS_IGNORED)
        self._log_context.bind_agent(agent_id)

        caller = None
        if command.caller_number:
            try:
                caller = E164Number.parse(command.caller_number)
            except InvalidPhoneNumberError:
                logger.warning(
                    "Unparseable caller number: %s", mask_phone(command.caller_number)
                )

        call = await self._call_history.record(
            agent_id=agent_id,
            vapi_call_id=vapi_call_id,
            caller_number=caller,
            transcript=command.transcript,
            summary=command.summary,
            started_at=command.started_at,
            ended_at=command.ended_at,
        )
        if not call.is_recallable():
            logger.info(
                "Call %s stored without embedding (no text or no caller id)",
                vapi_call_id,
            )
        logger.info(
            "Recorded call %s (recallable=%s, ended=%s)",
            call.id,
            call.is_recallable(),
            _ended_reason_label(command.ended_reason),
        )

        queued = await self._queue_follow_up(call)
        if queued:
            logger.info("Queued %s for call %s", ", ".join(queued), call.id)
        return EndOfCallOutcome(STATUS_RECORDED, call=call, queued=queued)

    async def _queue_follow_up(self, call: Call) -> tuple[str, ...]:
        """Outbox rows for everything that follows from the call.

        Ids only: whoever runs them reads the stored call, so the transcript
        is never copied, and a re-delivered report that updated the call is
        what they see. The call id is the dedupe key, so a re-delivery does
        not queue the same work twice while the first is still waiting.
        """
        key = str(call.id)
        queued: list[str] = []

        if self._extraction_enabled:
            business_id = await self._business_of(call)
            payload = {
                "call_id": key,
                "agent_id": str(call.agent_id),
                "business_id": str(business_id) if business_id else None,
            }
            if await self._outbox.enqueue_job(
                JOB_EXTRACT_BOTTLENECKS, payload, dedupe_key=key
            ):
                queued.append(JOB_EXTRACT_BOTTLENECKS)

        # Only a caller with a number has a profile to learn into.
        if self._caller_profile_enabled and call.caller_number is not None:
            payload = {"call_id": key, "agent_id": str(call.agent_id)}
            if await self._outbox.enqueue_job(
                JOB_LEARN_CALLER_PROFILE, payload, dedupe_key=key
            ):
                queued.append(JOB_LEARN_CALLER_PROFILE)

        if await self._outbox.enqueue_event(
            EVENT_CALL_RECORDED, {"call_id": key}, dedupe_key=key
        ):
            queued.append(EVENT_CALL_RECORDED)
        return tuple(queued)

    async def _business_of(self, call: Call) -> BusinessSlug | None:
        """The business to learn for, or None to learn in the agent's own scope.

        Resolved here, while the call is fresh, rather than when the job
        runs: a case belongs to the business the agent served at the time.
        """
        try:
            business_id = await self._call_routing.resolve_business_id(call.agent_id)
        except BusinessNotAssignedError:
            return None
        except CallRoutingError as exc:
            # The call row is already flushed; learn in the agent's own scope.
            logger.warning("Business not resolved for call %s: %s", call.id, exc)
            return None
        self._log_context.bind_business(business_id)
        return business_id
