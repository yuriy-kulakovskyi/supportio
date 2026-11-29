"""Tool: recall how this support team solved a problem like the caller's.

Unlike `search_call_history`, this draws on every past caller of this
business, which is the whole point: a fix found once should not have to be
found again. It also works when the caller's number was withheld.
"""

from typing import Any

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.application.use_cases.search_resolved_cases import (
    SearchResolvedCasesQuery,
    SearchResolvedCasesUseCase,
)

TOOL_NAME = "search_resolved_cases"

NO_MATCH_REPLY = (
    "No previously resolved case covers this. Work it out from first "
    "principles and offer to follow up if you cannot."
)


class SearchResolvedCasesTool(Tool):
    def __init__(self, use_case: SearchResolvedCasesUseCase, limit: int = 3) -> None:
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
                    "Look up how this support team PREVIOUSLY SOLVED a problem "
                    "like the caller's, drawing on the resolved cases of all "
                    "past callers of this business. Use it when the caller "
                    "reports a problem, fault or blocker and you need a known "
                    "fix or workaround. "
                    "Do NOT use it for company facts such as policies, pricing "
                    "or hours -- that is search_knowledge_base -- and NOT for "
                    "what THIS caller said on earlier calls, which is "
                    "search_call_history."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": (
                                "The problem the caller is reporting, as a "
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
        query = str(arguments.get("query") or "").strip()
        if not query:
            return ToolResult(NO_MATCH_REPLY, matched=False)

        matches = await self._use_case.execute(
            SearchResolvedCasesQuery(
                business_id=context.business_id,
                agent_id=context.agent_id,
                query=query,
                limit=self._limit,
            )
        )
        if not matches:
            return ToolResult(NO_MATCH_REPLY, matched=False)

        # One speakable line, and nothing that could identify whoever this
        # was first learned from.
        parts = []
        for match in matches:
            problem = " ".join(match.bottleneck.problem.split())
            resolution = " ".join(match.bottleneck.resolution.split())
            parts.append(f"Previously: {problem} -- resolved by: {resolution}")
        return ToolResult(" ".join(parts), matched=True)
