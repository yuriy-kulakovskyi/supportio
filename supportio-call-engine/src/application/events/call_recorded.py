"""`call.recorded`: a finished call, as stored, for the business service.

The transcript and the resolved cases are left out for now: whether they
travel with this event or with one of their own is still to be decided with
the service that consumes it.
"""

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from src.application.events.base import EventBuilder
from src.application.services.agent_service import AgentService
from src.application.services.call_history_service import CallHistoryService
from src.domain.entities.outbox_message import EVENT_CALL_RECORDED, payload_uuid


class CallRecordedEventBuilder(EventBuilder):
    def __init__(self, call_history: CallHistoryService, agents: AgentService) -> None:
        self._call_history = call_history
        self._agents = agents

    @property
    def type(self) -> str:
        return EVENT_CALL_RECORDED

    async def build(self, payload: Mapping[str, Any]) -> dict[str, Any] | None:
        call = await self._call_history.get(payload_uuid(payload, "call_id"))
        if call is None:
            return None
        # The agent goes with its calls (ON DELETE CASCADE), so a stored call
        # always has one; None is only for a row deleted between the reads.
        agent = await self._agents.get(call.agent_id)
        if agent is None:
            return None

        return {
            "call_id": str(call.id),
            "vapi_call_id": call.vapi_call_id,
            # The business service's own id for the agent, so it never has to
            # map ours; the assistant id as a fallback for agents it has not
            # registered yet.
            "agent_external_id": agent.external_id,
            "vapi_assistant_id": agent.vapi_assistant_id,
            "business_id": str(agent.business_id) if agent.business_id else None,
            "caller_number": str(call.caller_number) if call.caller_number else None,
            "started_at": _iso(call.started_at),
            "ended_at": _iso(call.ended_at),
            "duration_seconds": call.duration_seconds,
            "summary": call.summary,
        }


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None
