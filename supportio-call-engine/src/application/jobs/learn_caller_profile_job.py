"""Job: learn stable facts about the caller (their name) from a finished call."""

from collections.abc import Mapping
from typing import Any

from src.application.jobs.base import Job, JobOutcome
from src.application.services.call_history_service import CallHistoryService
from src.application.services.caller_profile_service import CallerProfileService
from src.domain.entities.outbox_message import JOB_LEARN_CALLER_PROFILE, payload_uuid

CALL_GONE = "the call no longer exists; nothing to learn"
NO_CALLER = "the caller withheld their number; no profile to update"
UPDATED = "updated the caller profile"
NOTHING_NEW = "nothing new about the caller"


class LearnCallerProfileJob(Job):
    def __init__(
        self, call_history: CallHistoryService, caller_profiles: CallerProfileService
    ) -> None:
        self._call_history = call_history
        self._caller_profiles = caller_profiles

    @property
    def type(self) -> str:
        return JOB_LEARN_CALLER_PROFILE

    async def run(self, payload: Mapping[str, Any]) -> JobOutcome:
        call = await self._call_history.get(payload_uuid(payload, "call_id"))
        if call is None:
            return JobOutcome(CALL_GONE)
        if call.caller_number is None:
            return JobOutcome(NO_CALLER)

        profile = await self._caller_profiles.learn_from_call(
            agent_id=call.agent_id,
            caller_number=call.caller_number,
            transcript=call.transcript,
        )
        # That it changed, never the name itself: it is personal data.
        return JobOutcome(UPDATED if profile is not None else NOTHING_NEW)
