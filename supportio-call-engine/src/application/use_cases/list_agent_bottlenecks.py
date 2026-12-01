"""Use case: list what an agent has learned to resolve.

Thin by design: it is the operator-facing listing, and it keeps the
controller and the CLI away from the services.
"""

import uuid
from dataclasses import dataclass

from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.bottleneck import Bottleneck


@dataclass(frozen=True, slots=True)
class ListAgentBottlenecksQuery:
    agent_id: uuid.UUID
    limit: int = 50
    offset: int = 0


class ListAgentBottlenecksUseCase:
    def __init__(self, resolved_cases: ResolvedCaseService) -> None:
        self._resolved_cases = resolved_cases

    async def execute(self, query: ListAgentBottlenecksQuery) -> list[Bottleneck]:
        return await self._resolved_cases.list_for_agent(
            query.agent_id, limit=query.limit, offset=query.offset
        )
