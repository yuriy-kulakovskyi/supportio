"""Knowledge bases: storing chunks and finding the relevant ones.

A chunk belongs to a business when the agent it was loaded for has one, so
every agent of that business answers from it; otherwise to the agent alone.
"""

import uuid
from typing import Any

from src.application.ports.clock import Clock
from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.value_objects.business import BusinessSlug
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
        *,
        agent_id: uuid.UUID,
        business_id: BusinessSlug | None,
        chunks: list[str],
        title: str | None = None,
        source: str | None = None,
        metadata: dict[str, Any] | None = None,
        replace: bool = False,
    ) -> list[Knowledge]:
        """Embed and store chunks, numbered in the order given.

        With a business they become the business's knowledge; `agent_id`
        then only records which agent they were loaded through. `replace`
        swaps out whatever the same owner had before, in one step.
        """
        embeddings = await self._embeddings.embed_documents(chunks)
        # One moment for the whole batch: the chunks arrived together.
        now = self._clock.now()

        entities = [
            Knowledge(
                business_id=business_id,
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
        if not replace:
            return await self._repository.save_many(entities)
        if business_id is not None:
            return await self._repository.replace_for_business(business_id, entities)
        return await self._repository.replace_for_agent(agent_id, entities)

    async def search(
        self,
        *,
        agent_id: uuid.UUID,
        business_id: BusinessSlug | None,
        query: str,
        limit: int = 5,
        min_similarity: float = DEFAULT_MIN_SIMILARITY,
        relative_margin: float = DEFAULT_RELATIVE_MARGIN,
    ) -> list[KnowledgeMatch]:
        """The chunks relevant to `query`, best first; empty when none clears
        the floor."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search(
            business_id=business_id,
            agent_id=agent_id,
            query_embedding=query_embedding,
            limit=limit,
        )

        relevant = [m for m in matches if m.similarity >= min_similarity]
        if not relevant:
            return []

        cutoff = max(m.similarity for m in relevant) - relative_margin
        return [m for m in relevant if m.similarity >= cutoff]

    async def top_similarity(
        self, *, agent_id: uuid.UUID, business_id: BusinessSlug | None, query: str
    ) -> float:
        """How close the single nearest chunk is, unfiltered; 0.0 when the
        agent sees none. What the floor is calibrated against."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search(
            business_id=business_id,
            agent_id=agent_id,
            query_embedding=query_embedding,
            limit=1,
        )
        return matches[0].similarity if matches else 0.0
