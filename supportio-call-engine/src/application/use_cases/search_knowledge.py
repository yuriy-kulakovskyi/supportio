"""Use case: find the agent's knowledge relevant to a caller's question."""

import uuid
from dataclasses import dataclass

from src.application.services.knowledge_service import (
    DEFAULT_MIN_SIMILARITY,
    DEFAULT_RELATIVE_MARGIN,
    KnowledgeService,
)
from src.domain.entities.knowledge import KnowledgeMatch
from src.domain.value_objects.business import BusinessSlug

__all__ = [
    "DEFAULT_MIN_SIMILARITY",
    "DEFAULT_RELATIVE_MARGIN",
    "SearchKnowledgeQuery",
    "SearchKnowledgeUseCase",
]


@dataclass(frozen=True, slots=True)
class SearchKnowledgeQuery:
    agent_id: uuid.UUID
    # Required, though None is legitimate: an agent without a business sees
    # its own knowledge alone.
    business_id: BusinessSlug | None
    query: str
    limit: int = 5
    min_similarity: float = DEFAULT_MIN_SIMILARITY
    relative_margin: float = DEFAULT_RELATIVE_MARGIN


class SearchKnowledgeUseCase:
    def __init__(self, knowledge: KnowledgeService) -> None:
        self._knowledge = knowledge

    async def execute(self, query: SearchKnowledgeQuery) -> list[KnowledgeMatch]:
        return await self._knowledge.search(
            agent_id=query.agent_id,
            business_id=query.business_id,
            query=query.query,
            limit=query.limit,
            min_similarity=query.min_similarity,
            relative_margin=query.relative_margin,
        )
