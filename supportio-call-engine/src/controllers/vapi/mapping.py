"""Vapi payload -> use-case commands, and use-case outcomes -> Vapi replies."""

import json
from typing import Any

from src.application.use_cases.handle_tool_calls import (
    HandleToolCallsCommand,
    ToolCallCommand,
    ToolCallOutcome,
)
from src.application.use_cases.record_end_of_call import (
    EndOfCallOutcome,
    RecordEndOfCallCommand,
)
from src.application.use_cases.route_inbound_call import (
    RouteDecision,
    RouteInboundCallCommand,
)
from src.controllers.vapi.payload import FunctionCall, ToolCall, VapiMessage


def vapi_call_id(message: VapiMessage) -> str | None:
    return message.call.id if message.call else None


def assistant_id(message: VapiMessage) -> str | None:
    """The assistant the call is for, which Vapi reports in either of two places."""
    if message.assistant and message.assistant.id:
        return message.assistant.id
    return message.call.assistantId if message.call else None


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


def _arguments(function_call: FunctionCall) -> tuple[dict[str, Any], bool]:
    """The arguments, and whether they were unreadable.

    They sometimes arrive as a JSON string; one that is not JSON at all is
    flagged so the use case can report it.
    """
    args = function_call.arguments
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except json.JSONDecodeError:
            return {}, True
    return (args if isinstance(args, dict) else {}), False


def _tool_call(tool_call: ToolCall) -> ToolCallCommand:
    arguments, unparseable = _arguments(tool_call.function)
    return ToolCallCommand(
        call_id=tool_call.id,
        tool_name=tool_call.function.name,
        arguments=arguments,
        arguments_unparseable=unparseable,
    )


def to_tool_calls_command(message: VapiMessage) -> HandleToolCallsCommand:
    return HandleToolCallsCommand(
        dialled_number=_dialled_number(message),
        caller_number=_caller_number(message),
        tool_calls=[_tool_call(tool_call) for tool_call in message.toolCalls],
    )


def to_tool_calls_response(outcomes: list[ToolCallOutcome]) -> dict[str, Any]:
    return {"results": [_tool_call_result(outcome) for outcome in outcomes]}


def _tool_call_result(outcome: ToolCallOutcome) -> dict[str, str]:
    if outcome.error is not None:
        return {"toolCallId": outcome.call_id, "error": outcome.error}
    return {"toolCallId": outcome.call_id, "result": outcome.result or ""}


def to_end_of_call_command(message: VapiMessage) -> RecordEndOfCallCommand:
    transcript = (
        (message.artifact.transcript if message.artifact else None)
        or message.transcript
        or ""
    )
    summary = (
        message.analysis.summary if message.analysis else None
    ) or message.summary
    return RecordEndOfCallCommand(
        vapi_call_id=vapi_call_id(message),
        dialled_number=_dialled_number(message),
        caller_number=_caller_number(message),
        transcript=transcript,
        summary=summary,
        started_at=message.startedAt,
        ended_at=message.endedAt,
        ended_reason=message.endedReason,
    )


def to_end_of_call_response(outcome: EndOfCallOutcome) -> dict[str, str]:
    return {"status": outcome.status}


def to_route_command(message: VapiMessage) -> RouteInboundCallCommand:
    return RouteInboundCallCommand(
        dialled_number=_dialled_number(message),
        caller_number=_caller_number(message),
    )


def to_route_response(decision: RouteDecision) -> dict[str, str]:
    """Vapi's reply shape: `error` is spoken to the caller, then it hangs up."""
    if decision.assistant_id is not None:
        return {"assistantId": decision.assistant_id}
    return {"error": decision.refusal or ""}
