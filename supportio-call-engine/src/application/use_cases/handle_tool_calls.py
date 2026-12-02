"""Use case: answer the tool calls raised during a call.

Resolves which agent is speaking from the dialled number, then runs each
requested tool. Errors are returned per tool call, never raised, because
Vapi expects HTTP 200 with a result or an error for every call.

Each tool runs under a time limit: a caller is waiting on the line, so a
slow lookup is answered with a spoken fallback rather than dead air.
"""

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any

from src.application.ports.log_context import LogContext, NullLogContext
from src.application.services.call_routing_service import CallRoutingService
from src.application.tools.base import ToolContext
from src.application.tools.registry import ToolRegistry, UnknownToolError
from src.domain.errors.routing import BusinessNotAssignedError, CallRoutingError
from src.domain.value_objects.phone import (
    E164Number,
    InvalidPhoneNumberError,
    mask_phone,
)

logger = logging.getLogger(__name__)

NO_AGENT_ERROR = "No agent is assigned to this phone number."
# A result, not an error: the assistant reads it out and carries on, where
# an error tends to make it apologise or retry the same slow lookup.
TOOL_TIMEOUT_FALLBACK = "I couldn't look that up right now."
# What a failing tool reports instead of its exception: Vapi hands the error
# to the model, and the model may read it out, so internal details (driver
# messages, hostnames, SQL) must never get that far. The log keeps them.
TOOL_ERROR_REPLY = "That lookup failed; carry on without it."
DEFAULT_TOOL_TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True, slots=True)
class ToolCallCommand:
    call_id: str
    tool_name: str
    arguments: dict[str, Any] = field(default_factory=dict)
    # Set by whoever decoded the arguments when they could not be read, so
    # the tool still runs (on none) and the problem is still logged.
    arguments_unparseable: bool = False


@dataclass(frozen=True, slots=True)
class HandleToolCallsCommand:
    dialled_number: str | None
    tool_calls: list[ToolCallCommand]
    # Who rang in; absent when the caller withheld their number.
    caller_number: str | None = None


@dataclass(frozen=True, slots=True)
class ToolCallOutcome:
    call_id: str
    result: str | None = None
    error: str | None = None


def _parse_number(raw: str | None, label: str) -> E164Number | None:
    if not raw:
        return None
    try:
        return E164Number.parse(raw)
    except InvalidPhoneNumberError:
        logger.warning("Unparseable %s number: %s", label, mask_phone(raw))
        return None


class HandleToolCallsUseCase:
    def __init__(
        self,
        tool_registry: ToolRegistry,
        call_routing: CallRoutingService,
        tool_timeout_seconds: float = DEFAULT_TOOL_TIMEOUT_SECONDS,
        log_context: LogContext | None = None,
    ) -> None:
        self._tools = tool_registry
        self._call_routing = call_routing
        self._tool_timeout = tool_timeout_seconds
        self._log_context = log_context or NullLogContext()

    def tool_definitions(self) -> list[dict[str, Any]]:
        """The schemas of the tools this use case can run, to offer a model."""
        return self._tools.definitions()

    async def execute(self, command: HandleToolCallsCommand) -> list[ToolCallOutcome]:
        for tool_call in command.tool_calls:
            if tool_call.arguments_unparseable:
                logger.warning("Unparseable arguments for %s", tool_call.tool_name)

        context = await self._resolve_context(
            command.dialled_number, command.caller_number
        )

        outcomes = []
        for tool_call in command.tool_calls:
            outcomes.append(await self._run_one(context, tool_call))
        return outcomes

    async def _resolve_context(
        self, dialled: str | None, caller: str | None
    ) -> ToolContext | str:
        """The context the tools run in, or why there is none."""
        number = _parse_number(dialled, "dialled")
        if number is None:
            return NO_AGENT_ERROR

        try:
            agent_id = await self._call_routing.resolve_agent_id(number)
        except CallRoutingError as exc:
            logger.warning("Call not routed: %s", exc)
            # The reason stays in the log; Vapi reads the reply out, so it
            # gets the same fixed line whatever the routing failure was.
            return NO_AGENT_ERROR
        # Routing is where this request learns who is on the call, so every
        # line logged from here on -- tools included -- carries it.
        self._log_context.bind_agent(agent_id)

        try:
            business_id = await self._call_routing.resolve_business_id(agent_id)
            self._log_context.bind_business(business_id)
        except BusinessNotAssignedError:
            # Tools fall back to the agent's own scope.
            business_id = None
        except CallRoutingError as exc:
            logger.warning("Call not routed: %s", exc)
            # The reason stays in the log; Vapi reads the reply out, so it
            # gets the same fixed line whatever the routing failure was.
            return NO_AGENT_ERROR

        # A withheld or malformed caller id is not fatal: tools that need it
        # say so themselves, and the rest work regardless.
        return ToolContext(
            agent_id=agent_id,
            business_id=business_id,
            caller_number=_parse_number(caller, "caller"),
        )

    async def _run_one(
        self, context: ToolContext | str, tool_call: ToolCallCommand
    ) -> ToolCallOutcome:
        try:
            tool = self._tools.get(tool_call.tool_name)
        except UnknownToolError as exc:
            return ToolCallOutcome(tool_call.call_id, error=str(exc))

        if isinstance(context, str):
            return ToolCallOutcome(tool_call.call_id, error=context)

        try:
            result = await asyncio.wait_for(
                tool.execute(context, tool_call.arguments), self._tool_timeout
            )
        except TimeoutError:
            logger.warning(
                "Tool %s timed out after %.2fs",
                tool_call.tool_name,
                self._tool_timeout,
            )
            return ToolCallOutcome(tool_call.call_id, result=TOOL_TIMEOUT_FALLBACK)
        except Exception:
            logger.exception("Tool %s failed", tool_call.tool_name)
            return ToolCallOutcome(tool_call.call_id, error=TOOL_ERROR_REPLY)

        logger.info(
            "tool=%s agent=%s business=%s matched=%s",
            tool_call.tool_name,
            context.agent_id,
            context.business_id,
            result.matched,
        )
        return ToolCallOutcome(tool_call.call_id, result=result.text)
