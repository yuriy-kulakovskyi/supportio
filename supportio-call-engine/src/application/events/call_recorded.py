"""`call.recorded`: a finished call, as stored, for the business service.

Built when it is sent, which is after the call's jobs have run or failed for
good, so the caller's name and the resolved cases are final. The exact shape
is the contract in docs/tasks/phase-3-node-integration.md (U-3).
"""

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from src.application.events.base import EventBuilder
from src.application.services.agent_service import AgentService
from src.application.services.call_history_service import CallHistoryService
from src.application.services.caller_profile_service import CallerProfileService
from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.outbox_message import EVENT_CALL_RECORDED, payload_uuid

# UTF-8 bytes of transcript one message carries: with the rest of the payload
# it stays far under SQS's 256 KB limit.
TRANSCRIPT_MAX_BYTES = 200_000


class CallRecordedEventBuilder(EventBuilder):
    def __init__(
        self,
        call_history: CallHistoryService,
        agents: AgentService,
        caller_profiles: CallerProfileService,
        resolved_cases: ResolvedCaseService,
    ) -> None:
        self._call_history = call_history
        self._agents = agents
        self._caller_profiles = caller_profiles
        self._resolved_cases = resolved_cases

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
        # The portal refuses a call without a caller, or of an agent it did
        # not create: there is no business to file it under.
        if (
            call.caller_number is None
            or agent.external_id is None
            or agent.business_id is None
        ):
            return None

        profile = await self._caller_profiles.get(agent.id, call.caller_number)
        cases = await self._resolved_cases.list_for_call(call.id)
        transcript, truncated = _cut(call.transcript)

        return {
            "call_id": str(call.id),
            "vapi_call_id": call.vapi_call_id,
            "agent_external_id": agent.external_id,
            "vapi_assistant_id": agent.vapi_assistant_id,
            "business_id": str(agent.business_id),
            "caller": {
                "number": str(call.caller_number),
                "name": profile.name if profile else None,
            },
            "started_at": _iso(call.started_at),
            "ended_at": _iso(call.ended_at),
            "duration_seconds": call.duration_seconds,
            "summary": call.summary,
            "transcript": transcript,
            "transcript_truncated": truncated,
            # Transcripts stay out of S3 for now; kept so they can move there
            # without a new version.
            "transcript_s3_key": None,
            "resolved_cases": [
                {
                    "id": str(case.id),
                    "problem": case.problem,
                    "resolution": case.resolution,
                }
                for case in cases
            ],
        }


def _cut(transcript: str) -> tuple[str | None, bool]:
    """At most TRANSCRIPT_MAX_BYTES of UTF-8, the beginning kept; None for
    a call that had none."""
    if not transcript:
        return None, False
    encoded = transcript.encode()
    if len(encoded) <= TRANSCRIPT_MAX_BYTES:
        return transcript, False
    # A character cut in half at the edge is dropped, never half-sent.
    return encoded[:TRANSCRIPT_MAX_BYTES].decode(errors="ignore"), True


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None
