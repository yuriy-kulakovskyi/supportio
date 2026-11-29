"""The one tool the voice agent may call: search its knowledge base.

The agent answers generic questions on its own and reaches for this tool
only when it needs company-specific facts.
"""

from typing import Any

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.application.use_cases.search_knowledge import (
    SearchKnowledgeQuery,
    SearchKnowledgeUseCase,
)

TOOL_NAME = "search_knowledge_base"

NO_MATCH_REPLY = (
    "No information about this was found in the knowledge base. "
    "Tell the caller you cannot confirm this and offer to follow up."
)


class SearchKnowledgeTool(Tool):
    def __init__(self, use_case: SearchKnowledgeUseCase, limit: int = 3) -> None:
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
                    "Look up company-specific facts in this agent's knowledge "
                    "base: policies, pricing, hours, procedures, product "
                    "details, account rules. Call it whenever answering needs "
                    "information about THIS company that you were not told in "
                    "your instructions. Do NOT call it for greetings, small "
                    "talk, general world knowledge, or anything already "
                    "covered by your instructions."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": (
                                "The caller's question, rephrased as a "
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
            SearchKnowledgeQuery(
                agent_id=context.agent_id, query=query, limit=self._limit
            )
        )
        if not matches:
            return ToolResult(NO_MATCH_REPLY, matched=False)

        # Vapi expects a single line of speakable text.
        text = " ".join(
            " ".join(match.knowledge.content.split()) for match in matches
        )
        return ToolResult(text, matched=True)
