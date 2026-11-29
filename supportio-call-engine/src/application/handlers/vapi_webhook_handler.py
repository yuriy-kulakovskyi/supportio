import json
import logging
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from config import settings
from src.application.use_cases.extract_bottlenecks import ExtractBottlenecksCommand
from src.application.use_cases.handle_tool_calls import (
    HandleToolCallsCommand,
    ToolCallCommand,
    ToolCallOutcome,
)
from src.application.use_cases.record_call import RecordCallCommand
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError

logger = logging.getLogger(__name__)

TOOL_CALLS_EVENT = "tool-calls"
END_OF_CALL_EVENT = "end-of-call-report"


class FunctionCall(BaseModel):
    name: str
    arguments: dict[str, Any] | str


class ToolCall(BaseModel):
    id: str
    function: FunctionCall


class VapiPhoneNumber(BaseModel):
    number: str | None = None


class VapiCustomer(BaseModel):
    number: str | None = None


class VapiCall(BaseModel):
    id: str | None = None
    phoneNumber: VapiPhoneNumber | None = None
    customer: VapiCustomer | None = None


class VapiArtifact(BaseModel):
    transcript: str | None = None


class VapiAnalysis(BaseModel):
    summary: str | None = None


class VapiMessage(BaseModel):
    type: str
    toolCalls: list[ToolCall] = []
    call: VapiCall | None = None
    phoneNumber: VapiPhoneNumber | None = None
    customer: VapiCustomer | None = None

    # end-of-call-report. Vapi has moved these around between versions, so
    # both the nested and the flat spellings are accepted.
    artifact: VapiArtifact | None = None
    analysis: VapiAnalysis | None = None
    transcript: str | None = None
    summary: str | None = None
    startedAt: datetime | None = None
    endedAt: datetime | None = None


class VapiWebhookPayload(BaseModel):
    message: VapiMessage


def _dialled_number(message: VapiMessage) -> str | None:
    """The agent-side number, which Vapi reports in either of two places."""
    call_number = message.call.phoneNumber if message.call else None
    for candidate in (message.phoneNumber, call_number):
        if candidate and candidate.number:
            return candidate.number
    return None


def _caller_number(message: VapiMessage) -> str | None:
    """The number the caller rang FROM, if they did not withhold it."""
    call_customer = message.call.customer if message.call else None
    for candidate in (message.customer, call_customer):
        if candidate and candidate.number:
            return candidate.number
    return None


def _arguments(function_call: FunctionCall) -> dict[str, Any]:
    """Arguments sometimes arrive as a JSON string."""
    args = function_call.arguments
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except json.JSONDecodeError:
            logger.warning("Unparseable arguments for %s", function_call.name)
            return {}
    return args if isinstance(args, dict) else {}


def to_command(message: VapiMessage) -> HandleToolCallsCommand:
    return HandleToolCallsCommand(
        dialled_number=_dialled_number(message),
        caller_number=_caller_number(message),
        tool_calls=[
            ToolCallCommand(
                call_id=tool_call.id,
                tool_name=tool_call.function.name,
                arguments=_arguments(tool_call.function),
            )
            for tool_call in message.toolCalls
        ],
    )


def to_response(outcome: ToolCallOutcome) -> dict[str, str]:
    if outcome.error is not None:
        return {"toolCallId": outcome.call_id, "error": outcome.error}
    return {"toolCallId": outcome.call_id, "result": outcome.result or ""}


async def record_end_of_call(
    message: VapiMessage, record_call, call_routing, extract_bottlenecks
) -> dict[str, str]:
    """Persist a finished call so later calls can recall it."""
    vapi_call_id = message.call.id if message.call else None
    dialled = _dialled_number(message)
    if not vapi_call_id or not dialled:
        logger.warning("end-of-call-report without a call id or dialled number")
        return {"status": "ignored"}

    try:
        number = E164Number.parse(dialled)
    except InvalidPhoneNumberError:
        logger.warning("Unparseable dialled number: %s", dialled)
        return {"status": "ignored"}

    agent_id = await call_routing.resolve_agent_id(number)
    if agent_id is None:
        logger.warning("end-of-call-report for unrouted number %s", number)
        return {"status": "ignored"}

    raw_caller = _caller_number(message)
    caller = None
    if raw_caller:
        try:
            caller = E164Number.parse(raw_caller)
        except InvalidPhoneNumberError:
            logger.warning("Unparseable caller number: %s", raw_caller)

    transcript = (
        message.artifact.transcript if message.artifact else None
    ) or message.transcript or ""
    summary = (message.analysis.summary if message.analysis else None) or message.summary

    call = await record_call.execute(
        RecordCallCommand(
            agent_id=agent_id,
            vapi_call_id=vapi_call_id,
            caller_number=caller,
            transcript=transcript,
            summary=summary,
            started_at=message.startedAt,
            ended_at=message.endedAt,
        )
    )
    logger.info("Recorded call %s (recallable=%s)", call.id, call.is_recallable())

    # TODO: publish call event to event bus with transcript, participants,
    # duration, and other metadata for other microservices to consume.
    # Payload: {call_id, agent_id, caller_number, transcript, started_at,
    # ended_at}

    # Learn from the call only once it is safely flushed. The order matters:
    # extraction must never be able to cost us the call row.
    if settings.bottleneck_extraction_enabled:
        # Resolved here, not next to `resolve_agent_id`: recording the call
        # does not need it, so extraction being off costs no extra query.
        business_id = await call_routing.resolve_business_id(agent_id)
        try:
            learned = await extract_bottlenecks.execute(
                ExtractBottlenecksCommand(
                    agent_id=agent_id,
                    call_id=call.id,
                    transcript=transcript,
                    summary=summary,
                    occurred_at=call.ended_at,
                    business_id=business_id,
                )
            )
            logger.info(
                "Learned %d resolved case(s) from call %s", len(learned), call.id
            )
        except Exception:
            # The call itself is already flushed and must survive this.
            # DB failures are contained by the SAVEPOINT in
            # replace_for_call().
            logger.exception("Bottleneck extraction failed for call %s", call.id)

    return {"status": "recorded"}
