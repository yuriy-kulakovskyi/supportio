"""Use case: persist a finished call, then learn from it.

Runs once per end-of-call report. The call row comes first and must
survive whatever the learning steps do: resolved cases and the caller's
profile are only learned once the call is saved, and a failure in either is
logged, never raised.
"""

import logging
import re
from dataclasses import dataclass, replace
from datetime import datetime

from src.application.ports.log_context import LogContext, NullLogContext
from src.application.services.call_history_service import CallHistoryService
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.caller_profile_service import CallerProfileService
from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.call import Call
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
    # False when extraction is switched off or the report was ignored.
    extraction_attempted: bool = False
    # What was learned; empty when extraction found nothing or failed.
    learned: tuple[Bottleneck, ...] = ()
    # Why extraction failed, when it did. The call is stored regardless.
    extraction_error: str | None = None
    # True when this call taught something new about the caller, e.g. a name.
    caller_profile_updated: bool = False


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
        resolved_cases: ResolvedCaseService,
        caller_profiles: CallerProfileService,
        *,
        extraction_enabled: bool = True,
        caller_profile_enabled: bool = True,
        log_context: LogContext | None = None,
    ) -> None:
        self._call_routing = call_routing
        self._call_history = call_history
        self._resolved_cases = resolved_cases
        self._caller_profiles = caller_profiles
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

        # TODO: publish call event to event bus with transcript, participants,
        # duration, and other metadata for other microservices to consume.
        # Payload: {call_id, agent_id, caller_number, transcript, started_at,
        # ended_at}

        # Learn from the call only once it is safely flushed. The order matters:
        # learning must never be able to cost us the call row.
        outcome = (
            await self._learn(call, command)
            if self._extraction_enabled
            else EndOfCallOutcome(STATUS_RECORDED, call=call)
        )
        if self._caller_profile_enabled:
            outcome = replace(
                outcome, caller_profile_updated=await self._learn_caller(call)
            )
        return outcome

    async def _learn_caller(self, call: Call) -> bool:
        """Update what is known about the caller; True when anything changed."""
        if call.caller_number is None:
            return False
        try:
            profile = await self._caller_profiles.learn_from_call(
                agent_id=call.agent_id,
                caller_number=call.caller_number,
                transcript=call.transcript,
            )
        except Exception:
            # The call itself is already flushed and must survive this; the
            # profile write has a SAVEPOINT of its own.
            logger.exception("Caller profile learning failed for call %s", call.id)
            return False
        if profile is None:
            return False
        # That it changed, never the name itself: it is personal data.
        logger.info("Updated the caller profile from call %s", call.id)
        return True

    async def _learn(
        self, call: Call, command: RecordEndOfCallCommand
    ) -> EndOfCallOutcome:
        # Resolved here, not next to the agent: recording the call does not
        # need it, so extraction being off costs no extra query.
        business_id = await self._business_of(call)
        try:
            extraction = await self._resolved_cases.extract(
                agent_id=call.agent_id,
                call_id=call.id,
                transcript=command.transcript,
                summary=command.summary,
                occurred_at=call.ended_at,
                business_id=business_id,
            )
        except Exception as exc:
            # The call itself is already flushed and must survive this.
            # DB failures are contained by the SAVEPOINT in
            # replace_for_call().
            logger.exception("Bottleneck extraction failed for call %s", call.id)
            return EndOfCallOutcome(
                STATUS_RECORDED,
                call=call,
                extraction_attempted=True,
                extraction_error=str(exc),
            )

        if extraction.rejected_reply is not None:
            logger.warning(
                "Extraction for call %s returned %s",
                call.id,
                extraction.rejected_reply,
            )
        logger.info(
            "Learned %d resolved case(s) from call %s",
            len(extraction.learned),
            call.id,
        )
        return EndOfCallOutcome(
            STATUS_RECORDED,
            call=call,
            extraction_attempted=True,
            learned=tuple(extraction.learned),
        )

    async def _business_of(self, call: Call) -> BusinessSlug | None:
        """The business to learn for, or None to learn in the agent's own scope."""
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
