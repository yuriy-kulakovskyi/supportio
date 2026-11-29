"""Use case: answer the tool calls raised during a call.

Resolves which agent is speaking from the dialled number, then runs each
requested tool. Errors are returned per tool call, never raised, because
Vapi expects HTTP 200 with a result or an error for every call.
"""

import logging
from dataclasses import dataclass, field
from typing import Any

from src.application.services.call_routing_service import CallRoutingService
from src.application.tools.base import ToolContext
from src.application.tools.registry import ToolRegistry, UnknownToolError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError

logger = logging.getLogger(__name__)

NO_AGENT_ERROR = "No agent is assigned to this phone number."


@dataclass(frozen=True, slots=True)
class ToolCallCommand:
    call_id: str
    tool_name: str
    arguments: dict[str, Any] = field(default_factory=dict)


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
        logger.warning("Unparseable %s number: %s", label, raw)
        return None


class HandleToolCallsUseCase:
    def __init__(
        self,
        tool_registry: ToolRegistry,
        call_routing: CallRoutingService,
    ) -> None:
        self._tools = tool_registry
        self._call_routing = call_routing

    async def execute(
        self, command: HandleToolCallsCommand
    ) -> list[ToolCallOutcome]:
        context = await self._resolve_context(
            command.dialled_number, command.caller_number
        )

        outcomes = []
        for tool_call in command.tool_calls:
            outcomes.append(await self._run_one(context, tool_call))
        return outcomes

    async def _resolve_context(
        self, dialled: str | None, caller: str | None
    ) -> ToolContext | None:
        number = _parse_number(dialled, "dialled")
        if number is None:
            return None

        agent_id = await self._call_routing.resolve_agent_id(number)
        if agent_id is None:
            logger.warning("No agent routed for number %s", number)
            return None

        business_id = await self._call_routing.resolve_business_id(agent_id)

        # A withheld or malformed caller id is not fatal: tools that need it
        # say so themselves, and the rest work regardless.
        return ToolContext(
            agent_id=agent_id,
            business_id=business_id,
            caller_number=_parse_number(caller, "caller"),
        )

    async def _run_one(
        self, context: ToolContext | None, tool_call: ToolCallCommand
    ) -> ToolCallOutcome:
        try:
            tool = self._tools.get(tool_call.tool_name)
        except UnknownToolError as exc:
            return ToolCallOutcome(tool_call.call_id, error=str(exc))

        if context is None:
            return ToolCallOutcome(tool_call.call_id, error=NO_AGENT_ERROR)

        try:
            result = await tool.execute(context, tool_call.arguments)
        except Exception as exc:
            logger.exception("Tool %s failed", tool_call.tool_name)
            return ToolCallOutcome(tool_call.call_id, error=str(exc))

        logger.info(
            "tool=%s agent=%s business=%s matched=%s",
            tool_call.tool_name,
            context.agent_id,
            context.business_id,
            result.matched,
        )
        return ToolCallOutcome(tool_call.call_id, result=result.text)
