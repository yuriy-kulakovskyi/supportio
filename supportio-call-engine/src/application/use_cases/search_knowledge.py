"""Use case: find the agent's knowledge relevant to a caller's question."""

import uuid
from dataclasses import dataclass

from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.knowledge import KnowledgeMatch
from src.domain.repositories.knowledge_repository import KnowledgeRepository

# Two gates, both measured against intfloat/multilingual-e5-base over a
# mixed English/Ukrainian knowledge base (18 queries, 4 chunks).
#
# E5 packs every similarity into a narrow high band, and it rewards matching
# the chunk's LANGUAGE as much as its topic: a bare Ukrainian greeting
# ("добрий день") scored 0.783 against a Ukrainian chunk, higher than any
# English off-topic query. On-topic queries bottomed out at 0.802, off-topic
# ones peaked at 0.788, so the floor sits between -- with only ~0.01 to spare.
#
# Re-measure with `python -m src.cli.calibrate` against real content before
# trusting it. The tool description, which stops the agent calling at all for small
# talk, is the stronger guard; this is the backstop.
DEFAULT_MIN_SIMILARITY = 0.795

# Having cleared the floor, drop chunks noticeably weaker than the best one,
# so one question does not get answered with three unrelated paragraphs.
DEFAULT_RELATIVE_MARGIN = 0.05


@dataclass(frozen=True, slots=True)
class SearchKnowledgeQuery:
    agent_id: uuid.UUID
    query: str
    limit: int = 5
    min_similarity: float = DEFAULT_MIN_SIMILARITY
    relative_margin: float = DEFAULT_RELATIVE_MARGIN


class SearchKnowledgeUseCase:
    def __init__(
        self,
        knowledge_repository: KnowledgeRepository,
        embedding_service: EmbeddingService,
    ) -> None:
        self._repository = knowledge_repository
        self._embeddings = embedding_service

    async def execute(self, query: SearchKnowledgeQuery) -> list[KnowledgeMatch]:
        query_embedding = await self._embeddings.embed_query(query.query)
        matches = await self._repository.search(
            query.agent_id, query_embedding, limit=query.limit
        )

        relevant = [m for m in matches if m.similarity >= query.min_similarity]
        if not relevant:
            return []

        cutoff = max(m.similarity for m in relevant) - query.relative_margin
        return [m for m in relevant if m.similarity >= cutoff]
