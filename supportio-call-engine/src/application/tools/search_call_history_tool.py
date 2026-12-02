"""Tool: recall who this caller is and what they said on previous calls."""

from typing import Any

from src.application.services.call_history_service import CallHistoryService
from src.application.services.caller_profile_service import CallerProfileService
from src.application.tools.base import Tool, ToolContext, ToolResult

TOOL_NAME = "search_call_history"

# At most two earlier calls: the latest, and the one most like the question.
# The model acts on whatever it is handed, so a page of old summaries --
# including how those calls ended -- is noise it may act on, not context.
RECENT_CALLS = 1
RELATED_CALLS = 1

NO_CALLER_REPLY = (
    "This caller's number is not available, so previous calls cannot be "
    "looked up. Continue without referring to earlier conversations."
)
NO_MATCH_REPLY = (
    "No earlier call from this caller covers that. Treat it as the first "
    "time it has come up."
)


class SearchCallHistoryTool(Tool):
    def __init__(
        self,
        call_history: CallHistoryService,
        caller_profiles: CallerProfileService,
    ) -> None:
        self._call_history = call_history
        self._caller_profiles = caller_profiles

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
                    "Recall who THIS caller is -- including their name -- and "
                    "what they discussed on previous calls. Use it when they "
                    "ask whether you remember them or their name, when they "
                    "refer to an earlier conversation ('as I said last time', "
                    "'about my previous request', 'did you sort out my "
                    "issue'), or when knowing their history would change your "
                    "answer. Do NOT use it for company facts -- that is "
                    "search_knowledge_base -- and not for anything said "
                    "earlier in THIS call, which you already know."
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
        profile = await self._caller_profiles.get(
            context.agent_id, context.caller_number
        )
        calls = await self._call_history.recall(
            context.agent_id,
            context.caller_number,
            query,
            limit=RELATED_CALLS,
            recent=RECENT_CALLS,
        )

        parts = []
        if profile is not None and profile.name:
            parts.append(f"The caller's name is {profile.name}.")
        for call in calls:
            when = (
                call.ended_at.date().isoformat() if call.ended_at else "an earlier call"
            )
            parts.append(f"On {when}: {' '.join(call.memory_text.split())}")

        if not parts:
            return ToolResult(NO_MATCH_REPLY, matched=False)
        return ToolResult(" ".join(parts), matched=True)
