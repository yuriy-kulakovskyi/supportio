"""Tool: recall what this caller said on previous calls."""

from typing import Any

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.application.use_cases.search_call_history import (
    SearchCallHistoryQuery,
    SearchCallHistoryUseCase,
)

TOOL_NAME = "search_call_history"

NO_CALLER_REPLY = (
    "This caller's number is not available, so previous calls cannot be "
    "looked up. Continue without referring to earlier conversations."
)
NO_MATCH_REPLY = (
    "No earlier call from this caller covers that. Treat it as the first "
    "time it has come up."
)


class SearchCallHistoryTool(Tool):
    def __init__(self, use_case: SearchCallHistoryUseCase, limit: int = 3) -> None:
        self._use_case = use_case
        self._limit = limit

    @property
    def name(self) -> str:
        return TOOL_NAME

    @property
    def definition(self) -> dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": TOOL_NAME,
                "description": (
                    "Recall what THIS caller discussed on previous calls. Use "
                    "it when they refer to an earlier conversation ('as I "
                    "said last time', 'about my previous request', 'did you "
                    "sort out my issue'), or when knowing their history would "
                    "change your answer. Do NOT use it for company facts -- "
                    "that is search_knowledge_base -- and not for anything "
                    "said earlier in THIS call, which you already know."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": (
                                "What to look for in their past calls, as a "
                                "standalone search query."
                            ),
                        }
                    },
                    "required": ["query"],
                },
            },
        }

    async def execute(
        self, context: ToolContext, arguments: dict[str, Any]
    ) -> ToolResult:
        if context.caller_number is None:
            return ToolResult(NO_CALLER_REPLY, matched=False)

        query = str(arguments.get("query") or "").strip()
        if not query:
            return ToolResult(NO_MATCH_REPLY, matched=False)

        matches = await self._use_case.execute(
            SearchCallHistoryQuery(
                agent_id=context.agent_id,
                caller_number=context.caller_number,
                query=query,
                limit=self._limit,
            )
        )
        if not matches:
            return ToolResult(NO_MATCH_REPLY, matched=False)

        parts = []
        for match in matches:
            when = (
                match.call.ended_at.date().isoformat()
                if match.call.ended_at
                else "an earlier call"
            )
            parts.append(f"On {when}: {' '.join(match.call.memory_text.split())}")
        return ToolResult(" ".join(parts), matched=True)
