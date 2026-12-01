"""An agent's knowledge base: storing chunks and finding the relevant ones."""

import uuid
from typing import Any

from src.application.ports.clock import Clock
from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.infrastructure.repositories.knowledge_repository import KnowledgeRepository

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


class KnowledgeService:
    def __init__(
        self,
        knowledge_repository: KnowledgeRepository,
        embedding_service: EmbeddingService,
        clock: Clock,
    ) -> None:
        self._repository = knowledge_repository
        self._embeddings = embedding_service
        self._clock = clock

    async def ingest(
        self,
        agent_id: uuid.UUID,
        chunks: list[str],
        *,
        title: str | None = None,
        source: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> list[Knowledge]:
        """Embed and store chunks, numbered in the order given."""
        if not chunks:
            return []

        embeddings = await self._embeddings.embed_documents(chunks)
        # One moment for the whole batch: the chunks arrived together.
        now = self._clock.now()

        entities = [
            Knowledge(
                agent_id=agent_id,
                content=content,
                embedding=embedding,
                title=title,
                source=source,
                chunk_index=index,
                # Each chunk its own copy, so editing one never edits the rest.
                metadata=dict(metadata or {}),
                created_at=now,
            )
            for index, (content, embedding) in enumerate(
                zip(chunks, embeddings, strict=True)
            )
        ]
        return await self._repository.save_many(entities)

    async def delete_for_agent(self, agent_id: uuid.UUID) -> None:
        await self._repository.delete_for_agent(agent_id)

    async def search(
        self,
        agent_id: uuid.UUID,
        query: str,
        *,
        limit: int = 5,
        min_similarity: float = DEFAULT_MIN_SIMILARITY,
        relative_margin: float = DEFAULT_RELATIVE_MARGIN,
    ) -> list[KnowledgeMatch]:
        """The chunks relevant to `query`, best first; empty when none clears
        the floor."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search(agent_id, query_embedding, limit=limit)

        relevant = [m for m in matches if m.similarity >= min_similarity]
        if not relevant:
            return []

        cutoff = max(m.similarity for m in relevant) - relative_margin
        return [m for m in relevant if m.similarity >= cutoff]

    async def top_similarity(self, agent_id: uuid.UUID, query: str) -> float:
        """How close the single nearest chunk is, unfiltered; 0.0 when the
        agent has none. What the floor is calibrated against."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search(agent_id, query_embedding, limit=1)
        return matches[0].similarity if matches else 0.0
