"""Use case: list what a business has learned to resolve.

Thin by design: it is the operator-facing listing, and it keeps the
controller and the CLI away from the services. Unlike the agent listing,
it shows exactly the rows a live call would retrieve.
"""

import uuid
from dataclasses import dataclass

from src.application.services.resolved_case_service import ResolvedCaseService
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug


@dataclass(frozen=True, slots=True)
class ListBusinessBottlenecksQuery:
    # Required, though None is legitimate: the caller must decide, since an
    # agent with no business falls back to its own rows alone.
    business_id: BusinessSlug | None
    agent_id: uuid.UUID
    limit: int = 50
    offset: int = 0


class ListBusinessBottlenecksUseCase:
    def __init__(self, resolved_cases: ResolvedCaseService) -> None:
        self._resolved_cases = resolved_cases

    async def execute(self, query: ListBusinessBottlenecksQuery) -> list[Bottleneck]:
        return await self._resolved_cases.list_for_business(
            business_id=query.business_id,
            agent_id=query.agent_id,
            limit=query.limit,
            offset=query.offset,
        )
