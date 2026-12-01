"""Use case: find how this support team solved a problem like the caller's."""

import uuid
from dataclasses import dataclass

from src.application.services.resolved_case_service import (
    DEFAULT_MIN_SIMILARITY,
    ResolvedCaseService,
)
from src.domain.entities.bottleneck import BottleneckMatch
from src.domain.value_objects.business import BusinessSlug

__all__ = [
    "DEFAULT_MIN_SIMILARITY",
    "SearchResolvedCasesQuery",
    "SearchResolvedCasesUseCase",
]


@dataclass(frozen=True, slots=True)
class SearchResolvedCasesQuery:
    agent_id: uuid.UUID
    # Required, though None is legitimate: an agent with no business shares
    # with nobody but itself, and the caller must say so rather than drift
    # into it by omission.
    business_id: BusinessSlug | None
    query: str
    limit: int = 3
    min_similarity: float = DEFAULT_MIN_SIMILARITY


class SearchResolvedCasesUseCase:
    def __init__(self, resolved_cases: ResolvedCaseService) -> None:
        self._resolved_cases = resolved_cases

    async def execute(self, query: SearchResolvedCasesQuery) -> list[BottleneckMatch]:
        return await self._resolved_cases.search(
            business_id=query.business_id,
            agent_id=query.agent_id,
            query=query.query,
            limit=query.limit,
            min_similarity=query.min_similarity,
        )
