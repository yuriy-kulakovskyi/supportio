"""Use case: learn from a finished call what this agent managed to resolve."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime

from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class ExtractBottlenecksCommand:
    agent_id: uuid.UUID
    call_id: uuid.UUID
    transcript: str
    summary: str | None = None
    occurred_at: datetime | None = None
    # None is written as NULL and the row is still kept: a call that resolved
    # something must be remembered even when the business is unknown. It then
    # falls into the agent-only half of the retrieval scope.
    business_id: BusinessSlug | None = None


class ExtractBottlenecksUseCase:
    def __init__(self, resolved_cases: ResolvedCaseService) -> None:
        self._resolved_cases = resolved_cases

    async def execute(self, command: ExtractBottlenecksCommand) -> list[Bottleneck]:
        outcome = await self._resolved_cases.extract(
            agent_id=command.agent_id,
            call_id=command.call_id,
            transcript=command.transcript,
            summary=command.summary,
            occurred_at=command.occurred_at,
            business_id=command.business_id,
        )
        if outcome.rejected_reply is not None:
            logger.warning(
                "Extraction for call %s returned %s",
                command.call_id,
                outcome.rejected_reply,
            )
        return outcome.learned
