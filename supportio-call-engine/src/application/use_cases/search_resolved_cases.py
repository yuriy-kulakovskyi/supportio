"""Use case: find how this support team solved a problem like the caller's."""

import uuid
from dataclasses import dataclass

from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.bottleneck import BottleneckMatch
from src.domain.repositories.bottleneck_repository import BottleneckRepository
from src.domain.value_objects.business import BusinessSlug

# Business-wide, so a false positive means telling a caller about an
# unrelated problem -- the knowledge-base risk, not the narrow caller-scoped
# one that justifies the 0.75 floor in search_call_history. The blast radius
# is every agent of the business, which only strengthens the case for this
# floor. Set accordingly; re-measure with `python -m src.cli.calibrate`
# against real content.
DEFAULT_MIN_SIMILARITY = 0.80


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
    def __init__(
        self,
        bottleneck_repository: BottleneckRepository,
        embedding_service: EmbeddingService,
    ) -> None:
        self._repository = bottleneck_repository
        self._embeddings = embedding_service

    async def execute(self, query: SearchResolvedCasesQuery) -> list[BottleneckMatch]:
        query_embedding = await self._embeddings.embed_query(query.query)
        matches = await self._repository.search(
            business_id=query.business_id,
            agent_id=query.agent_id,
            query_embedding=query_embedding,
            limit=query.limit,
        )
        return [m for m in matches if m.similarity >= query.min_similarity]
