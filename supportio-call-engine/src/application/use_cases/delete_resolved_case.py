"""Use case: the business deleted a resolved case in the business service
(the portal), so its agents must stop using it."""

import logging
import uuid
from dataclasses import dataclass
from typing import Literal

from src.application.ports.log_context import LogContext
from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.value_objects.business import BusinessSlug

logger = logging.getLogger(__name__)

DeleteResolvedCaseOutcome = Literal["deleted", "unknown"]


@dataclass(frozen=True, slots=True)
class DeleteResolvedCaseCommand:
    bottleneck_id: uuid.UUID
    business_id: BusinessSlug


class DeleteResolvedCaseUseCase:
    def __init__(
        self, resolved_cases: ResolvedCaseService, log_context: LogContext
    ) -> None:
        self._resolved_cases = resolved_cases
        self._log_context = log_context

    async def execute(
        self, command: DeleteResolvedCaseCommand
    ) -> DeleteResolvedCaseOutcome:
        """Removed for good: the portal keeps the history, this service only
        needs its agents to stop telling callers about it. A redelivery, or an
        id this business doesn't have, changes nothing and is acknowledged."""
        self._log_context.bind_business(command.business_id)
        if not await self._resolved_cases.delete(
            command.bottleneck_id, command.business_id
        ):
            logger.info(
                "Deletion of an unknown resolved case %s dropped", command.bottleneck_id
            )
            return "unknown"

        logger.info(
            "Resolved case %s deleted by the business service", command.bottleneck_id
        )
        return "deleted"
