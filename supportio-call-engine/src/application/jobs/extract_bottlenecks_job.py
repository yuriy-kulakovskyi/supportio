"""Job: learn what a finished call resolved, after the webhook has replied.

Reads the call as it is stored now: the transcript never travels through
the outbox, and a re-delivered report that updated the call is picked up.
"""

from collections.abc import Mapping
from typing import Any

from src.application.jobs.base import Job, JobOutcome
from src.application.services.call_history_service import CallHistoryService
from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.outbox_message import JOB_EXTRACT_BOTTLENECKS, payload_uuid
from src.domain.value_objects.business import BusinessSlug, InvalidBusinessSlugError

CALL_GONE = "the call no longer exists; nothing to learn"


class ExtractBottlenecksJob(Job):
    def __init__(
        self, call_history: CallHistoryService, resolved_cases: ResolvedCaseService
    ) -> None:
        self._call_history = call_history
        self._resolved_cases = resolved_cases

    @property
    def type(self) -> str:
        return JOB_EXTRACT_BOTTLENECKS

    async def run(self, payload: Mapping[str, Any]) -> JobOutcome:
        call = await self._call_history.get(payload_uuid(payload, "call_id"))
        if call is None:
            # Deleted with its agent in the meantime: done, not an error.
            return JobOutcome(CALL_GONE)

        extraction = await self._resolved_cases.extract(
            agent_id=call.agent_id,
            call_id=call.id,
            transcript=call.transcript,
            summary=call.summary,
            occurred_at=call.ended_at,
            # The business as it was when the call ended, resolved by the
            # webhook: a case belongs to the business that resolved it.
            business_id=_business(payload.get("business_id")),
        )
        learned = len(extraction.learned)
        if extraction.rejected_reply is not None:
            return JobOutcome(
                f"the model returned {extraction.rejected_reply}; nothing learned"
            )
        return JobOutcome(f"learned {learned} resolved case(s)")


def _business(raw: Any) -> BusinessSlug | None:
    # A bad slug degrades to the agent's own scope, as an unknown business
    # does on the webhook path; it is no reason to lose what the call taught.
    if not isinstance(raw, str):
        return None
    try:
        return BusinessSlug.parse_or_none(raw)
    except InvalidBusinessSlugError:
        return None
